import type { Server } from 'socket.io';
import { describe, expect, it, vi } from 'vitest';

import { RoomGamePresenceListener } from './room-game-presence.listener.js';
import type { RoomEventsPublisher } from './events/room-events.publisher.js';
import type { GamePresenceLifecycleService } from '../game/game-presence-lifecycle.service.js';
import type { SocketServerRef } from './socket-server-ref.service.js';

describe('RoomGamePresenceListener', () => {
  // --------------------------------------------------------------------------
  // Authenticated socket binding
  // --------------------------------------------------------------------------

  it('delegates authenticated room sockets to the lifecycle coordinator', async () => {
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
          rooms: new Map([['room-123', new Set(['socket-A', 'socket-B'])]]),
        },
        sockets: new Map([
          ['socket-A', alice],
          ['socket-B', bob],
        ]),
      },
    } as unknown as Server;

    const bindStartedGameSocket = vi.fn().mockResolvedValue(undefined);
    const reconcileStartedGameParticipants = vi
      .fn()
      .mockResolvedValue(undefined);

    const listener = new RoomGamePresenceListener(
      {} as RoomEventsPublisher,
      { get: () => server } as SocketServerRef,
      {
        bindStartedGameSocket,
        reconcileStartedGameParticipants,
      } as unknown as GamePresenceLifecycleService,
    );

    await listener.bindStartedGame({
      roomId: 'room-123',
      gameId: 'game-123',
      phase: 'CLUE_SUBMISSION',
      roundNumber: 1,
      phaseEndsAt: new Date().toISOString(),
    });

    expect(bindStartedGameSocket).toHaveBeenCalledTimes(2);
    expect(bindStartedGameSocket).toHaveBeenCalledWith(
      alice,
      'room-123',
      'game-123',
      42,
    );
    expect(bindStartedGameSocket).toHaveBeenCalledWith(
      bob,
      'room-123',
      'game-123',
      99,
    );
  });

  // --------------------------------------------------------------------------
  // Socket eligibility checks
  // --------------------------------------------------------------------------

  it('skips sockets that are already disconnected', async () => {
    const alice = {
      id: 'socket-A',
      connected: false,
      rooms: new Set(['room-123']),
      data: { user: { id: 42 } },
    };

    const server = {
      sockets: {
        adapter: {
          rooms: new Map([['room-123', new Set(['socket-A'])]]),
        },
        sockets: new Map([['socket-A', alice]]),
      },
    } as unknown as Server;

    const bindStartedGameSocket = vi.fn();
    const reconcileStartedGameParticipants = vi
      .fn()
      .mockResolvedValue(undefined);

    const listener = new RoomGamePresenceListener(
      {} as RoomEventsPublisher,
      { get: () => server } as SocketServerRef,
      {
        bindStartedGameSocket,
        reconcileStartedGameParticipants,
      } as unknown as GamePresenceLifecycleService,
    );

    await listener.bindStartedGame({
      roomId: 'room-123',
      gameId: 'game-123',
      phase: 'CLUE_SUBMISSION',
      roundNumber: 1,
      phaseEndsAt: new Date().toISOString(),
    });

    expect(bindStartedGameSocket).not.toHaveBeenCalled();
  });

  it('skips sockets without an authenticated user', async () => {
    const guest = {
      id: 'socket-guest',
      connected: true,
      rooms: new Set(['room-123']),
      data: {},
    };

    const server = {
      sockets: {
        adapter: {
          rooms: new Map([['room-123', new Set(['socket-guest'])]]),
        },
        sockets: new Map([['socket-guest', guest]]),
      },
    } as unknown as Server;

    const bindStartedGameSocket = vi.fn();
    const reconcileStartedGameParticipants = vi
      .fn()
      .mockResolvedValue(undefined);

    const listener = new RoomGamePresenceListener(
      {} as RoomEventsPublisher,
      { get: () => server } as SocketServerRef,
      {
        bindStartedGameSocket,
        reconcileStartedGameParticipants,
      } as unknown as GamePresenceLifecycleService,
    );

    await listener.bindStartedGame({
      roomId: 'room-123',
      gameId: 'game-123',
      phase: 'CLUE_SUBMISSION',
      roundNumber: 1,
      phaseEndsAt: new Date().toISOString(),
    });

    expect(bindStartedGameSocket).not.toHaveBeenCalled();
  });

  // --------------------------------------------------------------------------
  // Participant reconciliation
  // --------------------------------------------------------------------------

  it('reconciles the full roster even when no sockets are connected', async () => {
    const server = {
      sockets: {
        adapter: {
          rooms: new Map(),
        },
        sockets: new Map(),
      },
    } as unknown as Server;

    const bindStartedGameSocket = vi.fn();
    const reconcileStartedGameParticipants = vi
      .fn()
      .mockResolvedValue(undefined);

    const listener = new RoomGamePresenceListener(
      {} as RoomEventsPublisher,
      { get: () => server } as SocketServerRef,
      {
        bindStartedGameSocket,
        reconcileStartedGameParticipants,
      } as unknown as GamePresenceLifecycleService,
    );

    await listener.bindStartedGame({
      roomId: 'room-123',
      gameId: 'game-123',
      phase: 'CLUE_SUBMISSION',
      roundNumber: 1,
      phaseEndsAt: new Date().toISOString(),
    });

    expect(bindStartedGameSocket).not.toHaveBeenCalled();
    expect(reconcileStartedGameParticipants).toHaveBeenCalledExactlyOnceWith(
      'game-123',
    );
  });
});
