import { Injectable, Logger } from '@nestjs/common';
import type { Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service.js';
import { GameService } from './game.service.js';
import { GamePresenceService } from './game-presence.service.js';

@Injectable()
export class GamePresenceLifecycleService {
  private readonly logger = new Logger(GamePresenceLifecycleService.name);

  private readonly queues = new Map<string, Promise<void>>();

  constructor(
    private readonly gameService: GameService,
    private readonly presence: GamePresenceService,
    private readonly prisma: PrismaService,
  ) {}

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
      try {
        await this.gameService.markDisconnected(gameId, userId);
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
    // Authorize the player before modifying socket presence.
    const state = await this.gameService.getPlayerState(
      gameId,
      userId,
    );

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

    if (!wasAlreadyBound) {
      this.presence.bindSocket(
        gameId,
        userId,
        socket.id,
      );
    }

    try {
      return await this.gameService.reconnectPlayer(
        gameId,
        userId,
      );
    } catch (error) {
      // Only undo a socket binding created by this operation.
      if (!wasAlreadyBound) {
        this.presence.unbindSocket(socket.id);
      }

      if (this.isGameNotActive(error)) {
        return this.gameService.getPlayerState(gameId, userId);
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


  async bindStartedGameSocket(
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
}
