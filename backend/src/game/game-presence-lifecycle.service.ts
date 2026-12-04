import { Injectable, Logger } from '@nestjs/common';
import type { Socket } from 'socket.io';

import { GameService } from './game.service.js';
import { GamePresenceService } from './game-presence.service.js';

@Injectable()
export class GamePresenceLifecycleService {
  private readonly logger = new Logger(GamePresenceLifecycleService.name);

  private readonly queues = new Map<string, Promise<void>>();

  constructor(
    private readonly gameService: GameService,
    private readonly presence: GamePresenceService,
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
      const firstSocket = this.presence.bindSocket(
        gameId,
        userId,
        socket.id,
      );

      if (!firstSocket) {
        return state;
      }

      try {
        // M1 validates whether the game/player can reconnect.
        return await this.gameService.reconnectPlayer(
          gameId,
          userId,
        );
      } catch (error) {
        // Undo our new association on failure.
        this.presence.unbindSocket(socket.id);

        if (this.isGameNotActive(error)) {
          // Terminal games allow state retrieval, not mutation.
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
}