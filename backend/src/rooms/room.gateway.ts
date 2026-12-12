// ============================================================================
// NestJS
// ============================================================================
import { ForbiddenException, Logger, OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WsException,
} from '@nestjs/websockets';

// ============================================================================
// Socket.IO and RxJS
// ============================================================================
import type { Server, Socket } from 'socket.io';
import type { Subscription } from 'rxjs';

// ============================================================================
// M1 - Game module
// ============================================================================
import { GamePresenceLifecycleService } from '../game/game-presence-lifecycle.service.js';

// ============================================================================
// Authentication
// ============================================================================
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type.js';
import { WsSessionAuthService } from '../auth/ws-session-auth.service.js';

// ============================================================================
// M4 - Rooms module
// ============================================================================
import { JoinSocketRoomDto } from './dto/join-socket-room.dto.js';
import { RoomEventsPublisher } from './events/room-events.publisher.js';
import type { RoomPlayerLeftPayload } from './events/room-events.types.js';
import { RoomsService } from './rooms.service.js';
import { SocketServerRef } from './socket-server-ref.service.js';

// ============================================================================
// ROOM GATEWAY
// ============================================================================
@WebSocketGateway({
  cors: {
    origin: process.env.APP_ORIGIN,
    credentials: true,
  },
})
export class RoomGateway implements OnGatewayInit, OnModuleDestroy {
  // --------------------------------------------------------------------------
  // Dependencies and internal state
  // --------------------------------------------------------------------------
  private subscription?: Subscription;
  private readonly logger = new Logger(RoomGateway.name);

  constructor(
    private readonly roomEventsPublisher: RoomEventsPublisher,
    private readonly roomsService: RoomsService,
    private readonly wsAuth: WsSessionAuthService,
    private readonly socketServerRef: SocketServerRef,
    private readonly gamePresenceLifecycleService: GamePresenceLifecycleService,
  ) {}

  // ==========================================================================
  // 1. GATEWAY LIFECYCLE AND EVENT SUBSCRIPTIONS
  // ==========================================================================

  afterInit(server: Server): void {
    this.socketServerRef.set(server);

    // M2: authenticate every Socket.IO connection using its session cookie.
    server.use((socket, next) => {
      void this.wsAuth.authenticate(socket).then(
        () => next(),
        () => next(new Error('Unauthorized connection')),
      );
    });

    // M1/M4: broadcast room events to connected members.
    this.subscription = this.roomEventsPublisher.events$.subscribe(
      ({ event, payload }) => {
        server.to(payload.roomId).emit(event, payload);

        if (event === 'room.player_left') {
          void this.removeDepartedPlayerSockets(server, payload).catch(
            (error: unknown) => {
              this.logger.error(
                'Failed to remove departed player sockets from room',
                error instanceof Error ? error.stack : String(error),
              );
            },
          );
        }
      },
    );
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
  }

  // ==========================================================================
  // 2. SOCKET ROOM MEMBERSHIP
  // ==========================================================================

  @SubscribeMessage('room.join')
  async handleJoinRoom(
    @MessageBody() dto: JoinSocketRoomDto,
    @ConnectedSocket() client: Socket,
  ): Promise<void> {
    // The user identity comes exclusively from the authenticated session.
    const user = (client.data as { user?: AuthenticatedUser }).user;

    if (!user || !Number.isInteger(user.id)) {
      throw new WsException('Authentication required');
    }

    // M4: only room members are allowed to join the Socket.IO room.
    try {
      await this.roomsService.verifyPlayerMembership(dto.roomId, user.id);
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw new WsException('Access to this room denied');
      }

      throw error;
    }

    await client.join(dto.roomId);

    try {
      await this.gamePresenceLifecycleService.reconnectFromRoom(
        client,
        dto.roomId,
        user.id,
      );
    } catch (error: unknown) {
      this.logger.error(
        `Game presence restoration failed for user ${user.id} in room ${dto.roomId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // ==========================================================================
  // 3. PRIVATE SOCKET HELPERS
  // ==========================================================================

  private async removeDepartedPlayerSockets(
    server: Server,
    payload: RoomPlayerLeftPayload,
  ): Promise<void> {
    const sockets = await server.in(payload.roomId).fetchSockets();
    const departingSockets = sockets.filter((socket) => {
      const user = socket.data.user as AuthenticatedUser | undefined;
      return user?.id === payload.playerId;
    });

    await Promise.all(
      departingSockets.map(async (socket) => socket.leave(payload.roomId)),
    );
  }
}
