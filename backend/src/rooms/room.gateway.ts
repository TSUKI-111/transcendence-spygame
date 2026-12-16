// ============================================================================
// NestJS
// ============================================================================
import { ForbiddenException, Logger, OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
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
export class RoomGateway
  implements OnGatewayInit, OnGatewayDisconnect, OnModuleDestroy
{
  // --------------------------------------------------------------------------
  // Dependencies and internal state
  // --------------------------------------------------------------------------
  private subscription?: Subscription;
  private readonly logger = new Logger(RoomGateway.name);
  private readonly disconnectGracePeriodMs = 30_000;
  private readonly disconnectTimers = new Map<
    string,
    ReturnType<typeof setTimeout>
  >();
  private recoveryRetryTimer?: ReturnType<typeof setTimeout>;
  private recoveryRetryDelayMs = 5_000;
  private readonly recoveryRetryMaxDelayMs = 60_000;
  private recoveryInProgress = false;
  private isDestroyed = false;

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
    void this.recoverWaitingRoomDisconnectTimers();
  }

  private async recoverWaitingRoomDisconnectTimers(): Promise<void> {
    if (this.isDestroyed || this.recoveryInProgress) return;

    this.recoveryInProgress = true;

    try {
      const memberships = await this.roomsService.findWaitingRoomMemberships();

      if (this.isDestroyed) return;

      for (const membership of memberships) {
        this.scheduleDisconnectedPlayerRemoval(
          membership.roomId,
          membership.userId,
        );
      }

      this.recoveryRetryDelayMs = 5_000;

      this.logger.log(
        `Scheduled disconnect recovery for ${memberships.length} waiting-room memberships`,
      );
    } catch (error: unknown) {
      this.logger.error(
        'Failed to recover waiting-room disconnect timers',
        error instanceof Error ? error.stack : String(error),
      );

      this.scheduleRecoveryRetry();
    } finally {
      this.recoveryInProgress = false;
    }
  }

  private scheduleRecoveryRetry(): void {
    if (this.isDestroyed || this.recoveryRetryTimer) return;

    const delay = this.recoveryRetryDelayMs;

    this.recoveryRetryDelayMs = Math.min(
      delay * 2,
      this.recoveryRetryMaxDelayMs,
    );

    this.recoveryRetryTimer = setTimeout(() => {
      this.recoveryRetryTimer = undefined;
      void this.recoverWaitingRoomDisconnectTimers();
    }, delay);
  }

  onModuleDestroy(): void {
    this.isDestroyed = true;

    if (this.recoveryRetryTimer) {
      clearTimeout(this.recoveryRetryTimer);
      this.recoveryRetryTimer = undefined;
    }

    this.subscription?.unsubscribe();

    for (const timer of this.disconnectTimers.values()) {
      clearTimeout(timer);
    }

    this.disconnectTimers.clear();
  }

  /** Start the M4 grace period only after the user's last room socket disconnects. */
  handleDisconnect(client: Socket): void {
    const user = (client.data as { user?: AuthenticatedUser }).user;
    const roomIds = (client.data as { roomIds?: unknown }).roomIds;

    if (!user || !Number.isSafeInteger(user.id) || !Array.isArray(roomIds)) {
      return;
    }

    for (const roomId of roomIds) {
      if (typeof roomId === 'string') {
        this.scheduleDisconnectedPlayerRemoval(roomId, user.id);
      }
    }
  }

  // ==========================================================================
  // 2. SOCKET ROOM MEMBERSHIP
  // ==========================================================================

  @SubscribeMessage('room.join')
  async handleJoinRoom(
    @MessageBody() dto: JoinSocketRoomDto,
    @ConnectedSocket() client: Socket,
  ): Promise<void> {
    // Validate the payload at runtime as WebSocket payloads are untrusted.
    if (
      !dto ||
      typeof dto.roomId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        dto.roomId,
      )
    ) {
      throw new WsException('Invalid room.join payload');
    }

    // The user identity comes exclusively from the authenticated session.
    const user = (client.data as { user?: AuthenticatedUser }).user;

    if (!user || !Number.isInteger(user.id)) {
      throw new WsException('Authentication required');
    }

    try {
      await this.roomsService.verifyPlayerMembership(dto.roomId, user.id);
    } catch (error) {
      if (error instanceof ForbiddenException) {
        throw new WsException('Access to this room denied');
      }

      throw error;
    }

    // Annuler uniquement après confirmation de l'appartenance.
    this.clearDisconnectTimer(dto.roomId, user.id);

    await client.join(dto.roomId);

    const socketData = client.data as { roomIds?: string[] };
    const roomIds = socketData.roomIds ?? [];
    if (!roomIds.includes(dto.roomId)) {
      roomIds.push(dto.roomId);
    }
    socketData.roomIds = roomIds;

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

  private getDisconnectTimerKey(roomId: string, userId: number): string {
    return `${roomId}:${userId}`;
  }

  private clearDisconnectTimer(roomId: string, userId: number): void {
    const key = this.getDisconnectTimerKey(roomId, userId);
    const timer = this.disconnectTimers.get(key);

    if (timer) {
      clearTimeout(timer);
      this.disconnectTimers.delete(key);
    }
  }

  private scheduleDisconnectedPlayerRemoval(
    roomId: string,
    userId: number,
  ): void {
    const key = this.getDisconnectTimerKey(roomId, userId);
    this.clearDisconnectTimer(roomId, userId);

    // Start the timer immediately. At expiry, fetchSockets() decides whether
    // another tab/device is still connected to this room.
    const timer = setTimeout(() => {
      void this.expireDisconnectGracePeriod(roomId, userId, key, timer);
    }, this.disconnectGracePeriodMs);

    this.disconnectTimers.set(key, timer);
  }

  private async expireDisconnectGracePeriod(
    roomId: string,
    userId: number,
    key: string,
    timer: ReturnType<typeof setTimeout>,
  ): Promise<void> {
    // A reconnect may have cancelled/replaced this timer while sockets were fetched.
    if (this.disconnectTimers.get(key) !== timer) return;

    const server = this.socketServerRef.get();
    if (!server) {
      this.logger.warn(
        `Socket server unavailable while recovering room ${roomId}; retrying`,
      );
      this.scheduleDisconnectedPlayerRemoval(roomId, userId);
      return;
    }

    try {
      const sockets = await server.in(roomId).fetchSockets();
      const userStillConnected = sockets.some((socket) => {
        const socketUser = socket.data.user as AuthenticatedUser | undefined;
        return socketUser?.id === userId;
      });

      if (userStillConnected || this.disconnectTimers.get(key) !== timer) {
        return;
      }

      this.disconnectTimers.delete(key);
      await this.roomsService.removeDisconnectedPlayerFromWaitingRoom(
        roomId,
        userId,
      );
    } catch (error: unknown) {
      this.logger.error(
        `Failed to remove disconnected player ${userId} from room ${roomId}`,
        error instanceof Error ? error.stack : String(error),
      );

      this.scheduleDisconnectedPlayerRemoval(roomId, userId);
    } finally {
      if (this.disconnectTimers.get(key) === timer) {
        this.disconnectTimers.delete(key);
      }
    }
  }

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
      departingSockets.map(async (socket) => {
        await socket.leave(payload.roomId);
        const roomIds = (socket.data as { roomIds?: string[] }).roomIds;
        if (Array.isArray(roomIds)) {
          (socket.data as { roomIds?: string[] }).roomIds = roomIds.filter(
            (roomId) => roomId !== payload.roomId,
          );
        }
      }),
    );
  }
}
