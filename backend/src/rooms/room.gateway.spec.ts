// NestJS and external libraries
import { ForbiddenException, Logger } from '@nestjs/common';
import type { Server, Socket } from 'socket.io';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Room gateway and its dependencies
import type { GamePresenceLifecycleService } from '../game/game-presence-lifecycle.service.js';
import type { WsSessionAuthService } from '../auth/ws-session-auth.service.js';
import { RoomEventsPublisher } from './events/room-events.publisher.js';
import { RoomGateway } from './room.gateway.js';
import type { RoomsService } from './rooms.service.js';
import type { SocketServerRef } from './socket-server-ref.service.js';

describe('RoomGateway', () => {
  let gateway: RoomGateway;
  let publisher: RoomEventsPublisher;

  let verifyPlayerMembership: ReturnType<typeof vi.fn>;
  let authenticate: ReturnType<typeof vi.fn>;
  let fetchSockets: ReturnType<typeof vi.fn>;

  let mockServer: {
    use: ReturnType<typeof vi.fn>;
    to: ReturnType<typeof vi.fn>;
    in: ReturnType<typeof vi.fn>;
    emit: ReturnType<typeof vi.fn>;
  };
  let reconnectFromRoom: ReturnType<typeof vi.fn>;
  let removeDisconnectedPlayerFromWaitingRoom: ReturnType<typeof vi.fn>;
  let findWaitingRoomMemberships: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    publisher = new RoomEventsPublisher();

    verifyPlayerMembership = vi.fn().mockResolvedValue(undefined);
    authenticate = vi.fn().mockResolvedValue(undefined);
    fetchSockets = vi.fn().mockResolvedValue([]);
    findWaitingRoomMemberships = vi.fn().mockResolvedValue([]);

    mockServer = {
      use: vi.fn(),
      to: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnValue({ fetchSockets }),
      emit: vi.fn(),
    };

    removeDisconnectedPlayerFromWaitingRoom = vi
      .fn()
      .mockResolvedValue(undefined);

    const roomsService = {
      verifyPlayerMembership,
      removeDisconnectedPlayerFromWaitingRoom,
      findWaitingRoomMemberships,
    } as unknown as RoomsService;

    const wsAuth = {
      authenticate,
    } as unknown as WsSessionAuthService;

    const socketServerRef = {
      set: vi.fn(),
      get: vi.fn().mockReturnValue(mockServer),
    } as unknown as SocketServerRef;

    reconnectFromRoom = vi.fn().mockResolvedValue(undefined);

    const lifecycle = {
      reconnectFromRoom,
    } as unknown as GamePresenceLifecycleService;

    gateway = new RoomGateway(
      publisher,
      roomsService,
      wsAuth,
      socketServerRef,
      lifecycle,
    );

    gateway.afterInit(mockServer as unknown as Server);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // Connection authentication
  it('should register the WebSocket authentication middleware', async () => {
    expect(mockServer.use).toHaveBeenCalledTimes(1);

    const middleware = mockServer.use.mock.calls[0][0] as (
      socket: Socket,
      next: (error?: Error) => void,
    ) => void;

    const socket = {} as Socket;

    await new Promise<void>((resolve, reject) => {
      middleware(socket, (error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });

    expect(authenticate).toHaveBeenCalledWith(socket);
  });

  // Room access and membership
  it('should verify membership and join the room', async () => {
    const roomId = 'd1636ac8-350e-4488-a9f1-5ee7167dc35b';

    const client = {
      data: { user: { id: 42 } },
      join: vi.fn().mockResolvedValue(undefined),
    } as unknown as Socket;

    await gateway.handleJoinRoom({ roomId }, client);

    expect(verifyPlayerMembership).toHaveBeenCalledWith(roomId, 42);
    expect(client.join).toHaveBeenCalledWith(roomId);
    expect(reconnectFromRoom).toHaveBeenCalledWith(client, roomId, 42);
  });

  it('should reject a socket without an authenticated user', async () => {
    const client = {
      data: {},
      join: vi.fn(),
    } as unknown as Socket;

    await expect(
      gateway.handleJoinRoom(
        { roomId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b' },
        client,
      ),
    ).rejects.toThrow('Authentication required');

    expect(verifyPlayerMembership).not.toHaveBeenCalled();
    expect(client.join).not.toHaveBeenCalled();
    expect(reconnectFromRoom).not.toHaveBeenCalled();
  });

  it('should reject a user who is not a room member', async () => {
    verifyPlayerMembership.mockRejectedValueOnce(
      new ForbiddenException('You are not a member of this room'),
    );

    const client = {
      data: { user: { id: 42 } },
      join: vi.fn(),
    } as unknown as Socket;

    await expect(
      gateway.handleJoinRoom(
        { roomId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b' },
        client,
      ),
    ).rejects.toThrow('Access to this room denied');

    expect(client.join).not.toHaveBeenCalled();
    expect(reconnectFromRoom).not.toHaveBeenCalled();
  });

  // Room event broadcasting
  it('should emit room.player_joined to the correct room', () => {
    const payload = {
      roomId: 'room-123',
      player: {
        id: 42,
        username: 'player42',
        displayName: 'Player 42',
        avatarId: null,
        avatarUrl: null,
      },
    };

    publisher.publishPlayerJoined(payload);

    expect(mockServer.to).toHaveBeenCalledWith('room-123');
    expect(mockServer.emit).toHaveBeenCalledWith('room.player_joined', payload);
  });

  it('should emit room.player_left to the correct room', () => {
    const payload = {
      roomId: 'room-123',
      playerId: 42,
    };

    publisher.publishPlayerLeft(payload);

    expect(mockServer.to).toHaveBeenCalledWith('room-123');
    expect(mockServer.emit).toHaveBeenCalledWith('room.player_left', payload);
  });

  // Departing-player socket cleanup
  it('should remove all of the departing player sockets from only that room after broadcasting', async () => {
    const roomId = 'room-123';
    const eventOrder: string[] = [];

    function socketFor(userId: number, otherRoomId: string) {
      const rooms = new Set([roomId, otherRoomId]);
      return {
        data: { user: { id: userId } },
        rooms,
        connected: true,
        disconnect: vi.fn(),
        leave: vi.fn(async (leftRoomId: string) => {
          eventOrder.push(`leave:${userId}`);
          rooms.delete(leftRoomId);
        }),
      };
    }

    const departingSocketOne = socketFor(42, 'other-room-one');
    const departingSocketTwo = socketFor(42, 'other-room-two');
    const otherPlayerSocket = socketFor(99, 'other-player-room');

    fetchSockets.mockImplementation(async () => {
      eventOrder.push('fetch');
      return [departingSocketOne, departingSocketTwo, otherPlayerSocket];
    });
    mockServer.emit.mockImplementation(() => {
      eventOrder.push('broadcast');
    });

    publisher.publishPlayerLeft({ roomId, playerId: 42 });

    await vi.waitFor(() => {
      expect(departingSocketOne.leave).toHaveBeenCalledWith(roomId);
      expect(departingSocketTwo.leave).toHaveBeenCalledWith(roomId);
    });

    expect(mockServer.to).toHaveBeenCalledWith(roomId);
    expect(mockServer.emit).toHaveBeenCalledWith('room.player_left', {
      roomId,
      playerId: 42,
    });
    expect(mockServer.in).toHaveBeenCalledWith(roomId);
    expect(fetchSockets).toHaveBeenCalledTimes(1);
    expect(eventOrder.indexOf('broadcast')).toBeLessThan(
      eventOrder.indexOf('fetch'),
    );
    expect(eventOrder.indexOf('fetch')).toBeLessThan(
      eventOrder.indexOf('leave:42'),
    );

    for (const socket of [departingSocketOne, departingSocketTwo]) {
      expect(socket.rooms.has(roomId)).toBe(false);
      expect(socket.rooms.size).toBe(1);
      expect(socket.connected).toBe(true);
      expect(socket.disconnect).not.toHaveBeenCalled();
    }

    expect(otherPlayerSocket.rooms.has(roomId)).toBe(true);
    expect(otherPlayerSocket.leave).not.toHaveBeenCalled();
    expect(otherPlayerSocket.disconnect).not.toHaveBeenCalled();
  });

  it('should log socket lookup failures without losing the departure broadcast', async () => {
    const loggerError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const roomId = 'room-123';
    fetchSockets.mockRejectedValueOnce(new Error('Socket lookup failed'));

    try {
      publisher.publishPlayerLeft({ roomId, playerId: 42 });

      await vi.waitFor(() => {
        expect(loggerError).toHaveBeenCalledWith(
          'Failed to remove departed player sockets from room',
          expect.stringContaining('Socket lookup failed'),
        );
      });

      expect(mockServer.emit).toHaveBeenCalledWith('room.player_left', {
        roomId,
        playerId: 42,
      });
    } finally {
      loggerError.mockRestore();
    }
  });

  it('should emit room.host_changed to the correct room', () => {
    const payload = {
      roomId: 'room-123',
      previousHostId: 10,
      newHostId: 20,
    };

    publisher.publishHostChanged(payload);

    expect(mockServer.to).toHaveBeenCalledWith('room-123');
    expect(mockServer.emit).toHaveBeenCalledWith('room.host_changed', payload);
  });

  // Subscription lifecycle
  it('should unsubscribe from room events on module destroy', () => {
    const emitSpy = vi.spyOn(mockServer, 'emit');

    gateway.onModuleDestroy();

    publisher.publishPlayerLeft({
      roomId: 'room-123',
      playerId: 42,
    });

    expect(emitSpy).not.toHaveBeenCalled();
  });

  // Game presence restoration
  it('keeps room join successful if game presence restoration fails', async () => {
    const roomId = 'd1636ac8-350e-4488-a9f1-5ee7167dc35b';

    reconnectFromRoom.mockRejectedValueOnce(
      new Error('Database temporarily unavailable'),
    );

    const client = {
      data: { user: { id: 42 } },
      join: vi.fn().mockResolvedValue(undefined),
    } as unknown as Socket;

    await expect(
      gateway.handleJoinRoom({ roomId }, client),
    ).resolves.toBeUndefined();

    expect(verifyPlayerMembership).toHaveBeenCalledWith(roomId, 42);
    expect(client.join).toHaveBeenCalledWith(roomId);
    expect(reconnectFromRoom).toHaveBeenCalledWith(client, roomId, 42);
  });

  it('restores game presence only after joining the socket room', async () => {
    const roomId = 'd1636ac8-350e-4488-a9f1-5ee7167dc35b';
    const operations: string[] = [];

    const client = {
      data: { user: { id: 42 } },
      join: vi.fn().mockImplementation(async (joinedRoomId: string) => {
        operations.push(`room.join:${joinedRoomId}`);
      }),
    } as unknown as Socket;

    reconnectFromRoom.mockImplementation(async () => {
      operations.push('game.reconnect');
    });

    await gateway.handleJoinRoom({ roomId }, client);

    expect(operations).toEqual([`room.join:${roomId}`, 'game.reconnect']);
  });

  describe('disconnect grace period', () => {
    const roomId = 'd1636ac8-350e-4488-a9f1-5ee7167dc35b';
    const userId = 42;

    function disconnectedClient() {
      return {
        data: {
          user: { id: userId },
          roomIds: [roomId],
        },
      } as unknown as Socket;
    }

    it('schedules player removal after 30 seconds', async () => {
      vi.useFakeTimers();
      fetchSockets.mockResolvedValue([]);

      gateway.handleDisconnect(disconnectedClient());

      await vi.advanceTimersByTimeAsync(29_999);

      expect(removeDisconnectedPlayerFromWaitingRoom).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);

      expect(fetchSockets).toHaveBeenCalledTimes(1);
      expect(removeDisconnectedPlayerFromWaitingRoom).toHaveBeenCalledWith(
        roomId,
        userId,
      );
    });

    it('does not remove a player who reconnects during the grace period', async () => {
      vi.useFakeTimers();

      gateway.handleDisconnect(disconnectedClient());

      const client = {
        data: { user: { id: userId } },
        join: vi.fn().mockResolvedValue(undefined),
      } as unknown as Socket;

      await gateway.handleJoinRoom({ roomId }, client);

      await vi.advanceTimersByTimeAsync(30_000);

      expect(removeDisconnectedPlayerFromWaitingRoom).not.toHaveBeenCalled();
    });

    it('does not remove a player who still has another connected socket', async () => {
      vi.useFakeTimers();

      fetchSockets.mockResolvedValue([{ data: { user: { id: userId } } }]);

      gateway.handleDisconnect(disconnectedClient());

      await vi.advanceTimersByTimeAsync(30_000);

      expect(fetchSockets).toHaveBeenCalledWith();
      expect(removeDisconnectedPlayerFromWaitingRoom).not.toHaveBeenCalled();
    });

    it('does not cancel the timer when room membership verification fails', async () => {
      vi.useFakeTimers();

      gateway.handleDisconnect(disconnectedClient());

      verifyPlayerMembership.mockRejectedValueOnce(
        new ForbiddenException('Not a member'),
      );

      const client = {
        data: { user: { id: userId } },
        join: vi.fn(),
      } as unknown as Socket;

      await expect(gateway.handleJoinRoom({ roomId }, client)).rejects.toThrow(
        'Access to this room denied',
      );

      fetchSockets.mockResolvedValue([]);

      await vi.advanceTimersByTimeAsync(30_000);

      expect(removeDisconnectedPlayerFromWaitingRoom).toHaveBeenCalledWith(
        roomId,
        userId,
      );
    });

    it('recovers disconnect timers for waiting-room memberships', async () => {
      vi.useFakeTimers();

      findWaitingRoomMemberships.mockResolvedValue([
        { roomId: 'room-1', userId: 10 },
        { roomId: 'room-1', userId: 20 },
        { roomId: 'room-2', userId: 30 },
      ]);

      await gateway['recoverWaitingRoomDisconnectTimers']();

      await vi.advanceTimersByTimeAsync(30_000);

      expect(fetchSockets).toHaveBeenCalledTimes(3);

      expect(removeDisconnectedPlayerFromWaitingRoom).toHaveBeenCalledTimes(3);

      expect(removeDisconnectedPlayerFromWaitingRoom).toHaveBeenCalledWith(
        'room-1',
        10,
      );

      expect(removeDisconnectedPlayerFromWaitingRoom).toHaveBeenCalledWith(
        'room-1',
        20,
      );

      expect(removeDisconnectedPlayerFromWaitingRoom).toHaveBeenCalledWith(
        'room-2',
        30,
      );
    });

    it('retries waiting-room recovery after a database failure', async () => {
      vi.useFakeTimers();

      const loggerError = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      try {
        // Let the initial afterInit recovery finish.
        await vi.waitFor(() =>
          expect(gateway['recoveryInProgress']).toBe(false),
        );

        findWaitingRoomMemberships
          .mockRejectedValueOnce(new Error('Database unavailable'))
          .mockResolvedValueOnce([{ roomId: 'room-recovered', userId: 42 }]);

        await gateway['recoverWaitingRoomDisconnectTimers']();

        expect(findWaitingRoomMemberships).toHaveBeenCalledTimes(2);
        expect(loggerError).toHaveBeenCalledWith(
          'Failed to recover waiting-room disconnect timers',
          expect.stringContaining('Database unavailable'),
        );

        await vi.advanceTimersByTimeAsync(4_999);
        expect(findWaitingRoomMemberships).toHaveBeenCalledTimes(2);

        await vi.advanceTimersByTimeAsync(1);

        expect(findWaitingRoomMemberships).toHaveBeenCalledTimes(3);
      } finally {
        loggerError.mockRestore();
      }
    });

    it('cancels pending recovery retries on module destroy', async () => {
      vi.useFakeTimers();

      const loggerError = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      try {
        await vi.waitFor(() =>
          expect(gateway['recoveryInProgress']).toBe(false),
        );

        findWaitingRoomMemberships.mockRejectedValueOnce(
          new Error('Database unavailable'),
        );

        await gateway['recoverWaitingRoomDisconnectTimers']();

        const callsBeforeDestroy = findWaitingRoomMemberships.mock.calls.length;

        gateway.onModuleDestroy();

        await vi.advanceTimersByTimeAsync(60_000);

        expect(findWaitingRoomMemberships).toHaveBeenCalledTimes(
          callsBeforeDestroy,
        );
      } finally {
        loggerError.mockRestore();
      }
    });
  });
});
