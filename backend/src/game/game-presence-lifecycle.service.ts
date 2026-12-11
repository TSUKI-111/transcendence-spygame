import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { GameEventsService } from './game-events.service.js';
import type { Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service.js';
import { GameService } from './game.service.js';
import { GamePresenceService } from './game-presence.service.js';

@Injectable()
export class GamePresenceLifecycleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GamePresenceLifecycleService.name);

  private readonly queues = new Map<string, Promise<void>>();
  private readonly activeGameOperations = new Map<string, number>();
  private readonly pendingGameCleanup = new Set<string>();

  constructor(
    private readonly gameService: GameService,
    private readonly presence: GamePresenceService,
    private readonly prisma: PrismaService,
    private readonly gameEvents: GameEventsService
  ) {}

  private unsubscribeGameEvents?: () => void;


onModuleInit(): void {
  this.unsubscribeGameEvents = this.gameEvents.subscribe(
    async (event) => {
      if (event.name === 'game.ended') {
        const gameId = event.payload.gameId;
        const finish = this.beginGameOperation(gameId);

        // Immediately invalidate old socket bindings.
        this.presence.clearGame(gameId);

        try {
          // The game may already have been permanently deleted
          // by an earlier event listener.
          const game = await this.prisma.game.findUnique({
            where: { id: gameId },
            select: { id: true },
          });

          if (!game) {
            this.handleDeletedGame(gameId);
          }
        } finally {
          finish();
        }

        return;
      }

      if (event.name === 'game.deleted') {
        this.handleDeletedGame(event.payload.gameId);
        return;
      }

      if (
        event.name === 'game.player_updated' &&
        'participationStatus' in event.payload &&
        event.payload.participationStatus === 'DEPARTED'
      ) {
        this.presence.clearPlayer(
          event.payload.gameId,
          event.payload.userId,
        );
      }
    },
  );
}


  onModuleDestroy(): void {
    this.unsubscribeGameEvents?.();
  }
  // Serialize database transitions for one game/player.
  private enqueue<T>(
    gameId: string,
    userId: number,
    operation: () => Promise<T>,
  ): Promise<T> {
    const key = JSON.stringify([gameId, userId]);
    const previous = this.queues.get(key) ?? Promise.resolve();

    const result = previous.then(operation);

    // A failed operation must not block the queue forever.
    const tail = result.then(
      () => undefined,
      () => undefined,
    );

    this.queues.set(key, tail);

    void tail.then(() => {
      if (this.queues.get(key) === tail) {
        this.queues.delete(key);
      }
    });

    return result;
  }

  async disconnect(socketId: string): Promise<void> {
    const binding = this.presence.unbindSocket(socketId);

    if (!binding || !binding.lastSocket) {
      return;
    }

    const { gameId, userId } = binding;


    await this.enqueue(gameId, userId, async () => {
      // Another socket may have connected while this operation
      // was waiting in the queue.
      if (this.presence.hasConnectedSockets(gameId, userId)) {
        return;
      }

      try {
        await this.retryTransientDatabaseOperation(
        () => this.gameService.markDisconnected(gameId, userId),
        () => !this.presence.hasConnectedSockets(gameId, userId),
      );
      } catch (error) {
        // A finished game must not have its status changed.
        if (this.isGameNotActive(error)) {
          return;
        }

        this.logger.error(
          `Failed to disconnect player ${userId} from game ${gameId}`,
          error instanceof Error ? error.stack : String(error),
        );

        throw error;
      }
    });
  }


  async reconnect(
    socket: Socket,
    gameId: string,
    userId: number,
  ): ReturnType<GameService['getPlayerState']> {
    // Register the operation before asynchronous authorization.
    const finish = this.beginGameOperation(gameId);

    try {
      return await this.reconnectImpl(socket, gameId, userId);
    } finally {
      // Runs after success, rejection, or terminal-state recovery.
      finish();
    }
  }

  async reconnectImpl(
    socket: Socket,
    gameId: string,
    userId: number,
  ): ReturnType<GameService['getPlayerState']> {
    // Authorize the player before modifying socket presence.
  const state = await this.gameService.getPlayerState(
  gameId,
  userId,
  );

    // Terminal games are read-only.
    // getPlayerState() has already enforced M1's authorization rules.
    if (state.phase === 'FINISHED' || state.phase === 'TERMINATED') {
      return state;
    }

    if (!socket.connected) {
      return state;
    }

    return this.enqueue(gameId, userId, async () => {
      if (!socket.connected) {
        return state;
      }

      // true means this player had no tracked sockets.
    const wasAlreadyBound = this.presence.isBound(
      socket.id,
      gameId,
      userId,
    );


    try {

      if (!wasAlreadyBound) {
        this.presence.bindSocket(
          gameId,
          userId,
          socket.id,
        );
      }
      const updatedState = await this.retryTransientDatabaseOperation(
        () => this.gameService.reconnectPlayer(gameId, userId),
        () =>
          socket.connected &&
          this.presence.canRemainBound(socket.id, gameId, userId),
      );

      // Retry helper stopped because the socket or player
      // was no longer eligible to complete reconnection.
      if (updatedState === undefined) {
        if (!socket.connected) {
          return state;
        }

        throw new Error('GAME_PRESENCE_INVALIDATED');
      }

      // Game completion may happen while reconnectPlayer() is pending.
      // A successful database call does not guarantee the game is still active.
      if (!this.presence.canRemainBound(socket.id, gameId, userId)) {
        if (!socket.connected) {
          return updatedState;
        }

        throw new Error('GAME_PRESENCE_INVALIDATED');
      }

      return updatedState;
    } catch (error) {
      // Undo only a binding created by this reconnect operation.
      if (!wasAlreadyBound &&this.presence.isBound(socket.id, gameId, userId)) {
        this.presence.unbindSocket(socket.id);
      }

      if (this.isGameNotActive(error) || (error instanceof Error &&
        error.message === 'GAME_PRESENCE_INVALIDATED'))
        {

          // Re-authorize and retrieve the latest state.
          // Never return a stale state from before game completion.
          const latestState = await this.gameService.getPlayerState(
            gameId,
            userId,
          );

          if (
            latestState.phase === 'FINISHED' ||
            latestState.phase === 'TERMINATED'
          ) {
            return latestState;
          }

          // A nonterminal invalidation must not be mistaken
          // for a successfully completed game.
          throw error;
        }

      throw error;
    }

    });
  }

  private isGameNotActive(error: unknown): boolean {
    if (!(error instanceof Error)) {
      return false;
    }

    return (
      error.message === 'GAME_NOT_ACTIVE' ||
      ('code' in error && error.code === 'GAME_NOT_ACTIVE')
    );
  }
  private isTransientDatabaseError(error: unknown): boolean {
    if (
      typeof error !== 'object' ||
      error === null ||
      !('code' in error)
    ) {
      return false;
    }

    const transientCodes = new Set([
      'P1001', // Database unreachable
      'P1002', // Connection timeout
      'P1008', // Operation timeout
      'P1017', // Connection closed
      'P2024', // Connection pool timeout
      'P2034', // Transaction conflict / deadlock
    ]);

    return transientCodes.has(error.code as string);
  }


  private async retryTransientDatabaseOperation<T>(
    operation: () => Promise<T>,
    shouldAttempt: () => boolean,
  ): Promise<T | undefined> {
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (!shouldAttempt()) {
        return;
      }

      try {
        return await operation();
      } catch (error) {
        if (
          !this.isTransientDatabaseError(error) ||
          attempt === maxAttempts
        ) {
          throw error;
        }

        this.logger.warn(
          `Transient database failure; retrying after attempt ${attempt}`,
        );

        await new Promise<void>((resolve) =>
          setTimeout(resolve, attempt * 100),
        );
      }
    }
  }

  async reconcileMissingPlayer(
  gameId: string,
  userId: number,
  ): Promise<void> {
    await this.enqueue(gameId, userId, async () => {
      // Check presence only after earlier queued operations finish.
      if (this.presence.hasConnectedSockets(gameId, userId)) {
        return;
      }

      try {
        await this.retryTransientDatabaseOperation(
          () => this.gameService.markDisconnected(gameId, userId),
          () => !this.presence.hasConnectedSockets(gameId, userId),
        );
      } catch (error) {
        if (this.isGameNotActive(error)) {
          return;
        }

        throw error;
      }
    });
  }

  async reconcileStartedGameParticipants(gameId: string): Promise<void> {
    const participantIds =
      await this.gameService.getGamePresenceParticipantIds(gameId);

    const results = await Promise.allSettled(
      participantIds.map((userId) =>
        this.reconcileMissingPlayer(gameId, userId),
      ),
    );

    for (let i = 0; i < results.length; i++) {
      const result = results[i];

      if (result.status === 'rejected') {
        this.logger.error(
          `Failed to reconcile player ${participantIds[i]} in game ${gameId}`,
          result.reason instanceof Error
            ? result.reason.stack
            : String(result.reason),
        );
      }
      const failed = results.some(
        (result) => result.status === 'rejected');

      if (failed) {
        throw new Error(
          `GAME_PRESENCE_RECONCILIATION_FAILED: ${gameId}`,
        );
      }
    }
  }

  async reconcileActiveGamesOnStartup(): Promise<void> {
    const games = await this.prisma.game.findMany({
      where: {
        phase: {
          notIn: ['FINISHED', 'TERMINATED'],
        },
      },
      select: {
        id: true,
      },
      orderBy: {
        id: 'asc',
      },
    });

    for (const game of games) {
      await this.reconcileStartedGameParticipants(game.id);
    }
  }

  async bindStartedGameSocket(
    socket: Socket,
    roomId: string,
    gameId: string,
    userId: number,
  ): Promise<void> {
    const finish = this.beginGameOperation(gameId);

    try {
      await this.bindStartedGameSocketImpl(
        socket,
        roomId,
        gameId,
        userId,
      );
    } finally {
      finish();
    }
  }


  async bindStartedGameSocketImpl(
    socket: Socket,
    roomId: string,
    gameId: string,
    userId: number,
  ): Promise<void> {
    await this.enqueue(gameId, userId, async () => {
      // Check whether M1 allows this player to receive game events.
      const authorized = await this.gameService.canReceiveGameEvents(
        gameId,
        userId,
      );

      if (!authorized) {
        return;
      }

      // Authorization is asynchronous, so the socket may have
      // disconnected or left the room while we were waiting.
      if (!socket.connected || !socket.rooms.has(roomId)) {
        return;
      }

      this.presence.bindSocket(
        gameId,
        userId,
        socket.id,
      );
    });
  }

  async reconnectFromRoom(
    socket: Socket,
    roomId: string,
    userId: number,
  ): Promise<void> {
    if (!socket.connected || !socket.rooms.has(roomId)) {
      return;
    }

    const game = await this.prisma.game.findUnique({
      where: { roomId },
      select: { id: true },
    });

    if (!game) {
      // No game has started for this room.
      return;
    }

    // The socket may have disconnected during the DB query.
    if (!socket.connected || !socket.rooms.has(roomId)) {
      return;
    }

    await this.reconnect(socket, game.id, userId);
  }

  private beginGameOperation(gameId: string): () => void {
    const count = this.activeGameOperations.get(gameId) ?? 0;

    this.activeGameOperations.set(gameId, count + 1);

    let finished = false;

    return () => {
      if (finished) {
        return;
      }

      finished = true;

      const remaining =
        (this.activeGameOperations.get(gameId) ?? 1) - 1;

      if (remaining > 0) {
        this.activeGameOperations.set(gameId, remaining);
        return;
      }

      this.activeGameOperations.delete(gameId);

      if (this.pendingGameCleanup.delete(gameId)) {
        this.presence.releaseDeletedGame(gameId);
      }
    };
  }

  private handleDeletedGame(gameId: string): void {
    // A permanently deleted game must no longer accept bindings.
    this.presence.clearGame(gameId);

    if ((this.activeGameOperations.get(gameId) ?? 0) > 0) {
      // Keep terminal protection until earlier operations finish.
      this.pendingGameCleanup.add(gameId);
      return;
    }

    this.presence.releaseDeletedGame(gameId);
  }

}
