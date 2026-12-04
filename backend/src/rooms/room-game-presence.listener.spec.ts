import { describe, it, expect, vi } from 'vitest';
import type { Server } from 'socket.io';

import { RoomGamePresenceListener } from './room-game-presence.listener.js';
import type { RoomEventsPublisher } from './events/room-events.publisher.js';
import type { GameService } from '../game/game.service.js';
import type { GamePresenceService } from '../game/game-presence.service.js';
import type { SocketServerRef } from './socket-server-ref.service.js';

describe('RoomGamePresenceListener', () => {
  it('binds only authorized, connected room sockets', async () => {
    const alice = {
      id: 'socket-A',
      connected: true,
      rooms: new Set(['room-123']),
      data: { user: { id: 42 } },
    };

    const bob = {
      id: 'socket-B',
      connected: true,
      rooms: new Set(['room-123']),
      data: { user: { id: 99 } },
    };

    const server = {
      sockets: {
        adapter: {
          rooms: new Map([
            ['room-123', new Set(['socket-A', 'socket-B'])],
          ]),
        },
        sockets: new Map([
          ['socket-A', alice],
          ['socket-B', bob],
        ]),
      },
    } as unknown as Server;

    const bindSocket = vi.fn();
    const canReceiveGameEvents = vi.fn()
      .mockImplementation(async (_gameId: string, userId: number) =>
        userId === 42,
      );

    const listener = new RoomGamePresenceListener(
      {} as RoomEventsPublisher,
      { get: () => server } as SocketServerRef,
      { canReceiveGameEvents } as unknown as GameService,
      { bindSocket } as unknown as GamePresenceService,
    );

    await listener.bindStartedGame({
      roomId: 'room-123',
      gameId: 'game-123',
      phase: 'CLUE_SUBMISSION',
      roundNumber: 1,
      phaseEndsAt: new Date().toISOString(),
    });

    expect(bindSocket).toHaveBeenCalledOnce();
    expect(bindSocket).toHaveBeenCalledWith(
      'game-123',
      42,
      'socket-A',
    );
  });

  it('does not bind a socket that disconnects during authorization', async () => {
    const alice = {
      id: 'socket-A',
      connected: true,
      rooms: new Set(['room-123']),
      data: { user: { id: 42 } },
    };

    const server = {
      sockets: {
        adapter: {
          rooms: new Map([
            ['room-123', new Set(['socket-A'])],
          ]),
        },
        sockets: new Map([['socket-A', alice]]),
      },
    } as unknown as Server;

    const bindSocket = vi.fn();

    const listener = new RoomGamePresenceListener(
      {} as RoomEventsPublisher,
      { get: () => server } as SocketServerRef,
      {
        canReceiveGameEvents: vi.fn().mockImplementation(async () => {
          alice.connected = false;
          return true;
        }),
      } as unknown as GameService,
      { bindSocket } as unknown as GamePresenceService,
    );

    await listener.bindStartedGame({
      roomId: 'room-123',
      gameId: 'game-123',
      phase: 'CLUE_SUBMISSION',
      roundNumber: 1,
      phaseEndsAt: new Date().toISOString(),
    });

    expect(bindSocket).not.toHaveBeenCalled();
  });
});