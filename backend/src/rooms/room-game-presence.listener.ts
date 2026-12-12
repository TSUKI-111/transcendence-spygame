// ============================================================================
// NestJS
// ============================================================================
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

// ============================================================================
// External dependencies
// ============================================================================
import type { Subscription } from 'rxjs';

// ============================================================================
// M1 - Game module
// ============================================================================
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type.js';
import { GamePresenceLifecycleService } from '../game/game-presence-lifecycle.service.js';

// ============================================================================
// M4 - Rooms module
// ============================================================================
import { RoomEventsPublisher } from './events/room-events.publisher.js';
import type { RoomGameStartedPayload } from './events/room-events.types.js';
import { SocketServerRef } from './socket-server-ref.service.js';

// ============================================================================
// Room game presence listener
// ============================================================================
@Injectable()
export class RoomGamePresenceListener implements OnModuleInit, OnModuleDestroy {
  // --------------------------------------------------------------------------
  // Dependencies and internal state
  // --------------------------------------------------------------------------
  private subscription?: Subscription;

  constructor(
    private readonly roomEvents: RoomEventsPublisher,
    private readonly socketServerRef: SocketServerRef,
    private readonly lifecycle: GamePresenceLifecycleService,
  ) {}

  // ===========================================================================
  // 1. MODULE LIFECYCLE
  // ===========================================================================

  onModuleInit(): void {
    this.subscription = this.roomEvents.events$.subscribe(
      ({ event, payload }) => {
        if (event !== 'room.game_started') {
          return;
        }

        void this.bindStartedGame(payload).catch((error: unknown) => {
          console.error('Game-start presence binding failed:', error);
        });
      },
    );
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
  }

  // ===========================================================================
  // 2. GAME START PRESENCE BINDING
  // ===========================================================================

  async bindStartedGame(payload: RoomGameStartedPayload): Promise<void> {
    const server = this.socketServerRef.get();

    if (!server) {
      throw new Error('Socket.IO server is not initialized');
    }

    const socketIds = [
      ...(server.sockets.adapter.rooms.get(payload.roomId) ?? []),
    ];

    for (const socketId of socketIds) {
      const socket = server.sockets.sockets.get(socketId);

      if (!socket?.connected || !socket.rooms.has(payload.roomId)) {
        continue;
      }

      const user = socket.data.user as AuthenticatedUser | undefined;

      if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) {
        continue;
      }

      try {
        await this.lifecycle.bindStartedGameSocket(
          socket,
          payload.roomId,
          payload.gameId,
          user.id,
        );
      } catch (error: unknown) {
        console.error(
          `Could not associate socket ${socket.id} with game ${payload.gameId}:`,
          error,
        );
      }
    }

    // Reconcile every eligible participant, including players
    // who had no Socket.IO connection when the game started.
    await this.lifecycle.reconcileStartedGameParticipants(payload.gameId);
  }
}
