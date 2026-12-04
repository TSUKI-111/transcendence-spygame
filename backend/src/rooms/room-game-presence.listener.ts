import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';

import type { Subscription } from 'rxjs';

import { GameService } from '../game/game.service.js';
import { GamePresenceService } from '../game/game-presence.service.js';

import { RoomEventsPublisher } from './events/room-events.publisher.js';
import type { RoomGameStartedPayload } from './events/room-events.types.js';
import { SocketServerRef } from './socket-server-ref.service.js';

import type { AuthenticatedUser } from '../auth/types/authenticated-user.type.js';

@Injectable()
export class RoomGamePresenceListener
  implements OnModuleInit, OnModuleDestroy
{
  private subscription?: Subscription;

  constructor(
    private readonly roomEvents: RoomEventsPublisher,
    private readonly socketServerRef: SocketServerRef,
    private readonly gameService: GameService,
    private readonly gamePresence: GamePresenceService,
  ) {}

  onModuleInit(): void {
    this.subscription = this.roomEvents.events$.subscribe(
      ({ event, payload }) => {
        if (event !== 'room.game_started') {
          return;
        }

        void this.bindStartedGame(payload).catch((error) => {
          console.error('Game-start presence binding failed:', error);
        });
      },
    );
  }

  async bindStartedGame(
    payload: RoomGameStartedPayload,
  ): Promise<void> {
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

      if (
        !user ||
        !Number.isSafeInteger(user.id) ||
        user.id <= 0
      ) {
        continue;
      }

      try {
        const authorized =
          await this.gameService.canReceiveGameEvents(
            payload.gameId,
            user.id,
          );

        if (!authorized) {
          continue;
        }

        // Authorization is asynchronous.
        // The socket may have disconnected during the check.
        if (
          !socket.connected ||
          !socket.rooms.has(payload.roomId)
        ) {
          continue;
        }

        this.gamePresence.bindSocket(
          payload.gameId,
          user.id,
          socket.id,
        );
      } catch (error) {
        console.error(
          `Could not bind socket ${socket.id} to game ${payload.gameId}:`,
          error,
        );
      }
    }
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
  }
}