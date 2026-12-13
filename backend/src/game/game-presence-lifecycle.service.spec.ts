import { describe, it, expect, vi } from 'vitest';
import type { Socket } from 'socket.io';
import type { PrismaService } from '../prisma/prisma.service.js';
import { GamePresenceService } from './game-presence.service.js';
import { GamePresenceLifecycleService } from './game-presence-lifecycle.service.js';
import type { GameService } from './game.service.js';
import { Logger } from '@nestjs/common';
import { GameEventsService } from './game-events.service.js';

describe('GamePresenceLifecycleService', () => {
  it('does not disconnect a player when another tab remains', async () => {
    const presence = new GamePresenceService();

    presence.bindSocket('game-1', 42, 'tab-A');
    presence.bindSocket('game-1', 42, 'tab-B');

    const markDisconnected = vi.fn();

    const coordinator = new GamePresenceLifecycleService(
      { markDisconnected } as unknown as GameService,
      presence,{} as PrismaService
    );

    await coordinator.disconnect('tab-A');

    expect(markDisconnected).not.toHaveBeenCalled();

    await coordinator.disconnect('tab-B');

    expect(markDisconnected).toHaveBeenCalledOnce();
    expect(markDisconnected).toHaveBeenCalledWith('game-1', 42);
  });

  it('orders an old disconnect before a new reconnect', async () => {
    const presence = new GamePresenceService();
    presence.bindSocket('game-1', 42, 'old-socket');

    let finishDisconnect!: () => void;

    const disconnectPending = new Promise<void>((resolve) => {
      finishDisconnect = resolve;
    });

    const operations: string[] = [];

    const gameService = {
      getPlayerState: vi.fn().mockResolvedValue({
        gameId: 'game-1',
        phase: 'DISCUSSION',
      }),

      markDisconnected: vi.fn().mockImplementation(async () => {
        operations.push('disconnect-start');
        await disconnectPending;
        operations.push('disconnect-end');
      }),

      reconnectPlayer: vi.fn().mockImplementation(async () => {
        operations.push('reconnect');
        return {
          gameId: 'game-1',
          phase: 'DISCUSSION',
        };
      }),
    } as unknown as GameService;

    const coordinator = new GamePresenceLifecycleService(
      gameService,
      presence, {}as PrismaService
    );

    const disconnect = coordinator.disconnect('old-socket');

    const newSocket = {
      id: 'new-socket',
      connected: true,
    } as Socket;

    const reconnect = coordinator.reconnect(
      newSocket,
      'game-1',
      42,
    );

    // Let the asynchronous authorization step finish.
    await Promise.resolve();
    await Promise.resolve();

    expect(operations).not.toContain('reconnect');

    finishDisconnect();

    await Promise.all([disconnect, reconnect]);

    expect(operations).toEqual([
      'disconnect-start',
      'disconnect-end',
      'reconnect',
    ]);
  });
  it('marks a player disconnected when their socket closes during reconnection', async () => {
  const presence = new GamePresenceService();

  let finishReconnect!: () => void;

  const reconnectPending = new Promise<void>((resolve) => {
    finishReconnect = resolve;
  });

  const operations: string[] = [];

  const gameService = {
    getPlayerState: vi.fn().mockResolvedValue({
      gameId: 'game-1',
      phase: 'DISCUSSION',
    }),

    reconnectPlayer: vi.fn().mockImplementation(async () => {
      operations.push('reconnect-start');

      await reconnectPending;

      operations.push('reconnect-end');

      return {
        gameId: 'game-1',
        phase: 'DISCUSSION',
      };
    }),

    markDisconnected: vi.fn().mockImplementation(async () => {
      operations.push('disconnect');
    }),
  } as unknown as GameService;

  const coordinator = new GamePresenceLifecycleService(
    gameService,
    presence,
  ) as PrismaService;

  const socket = {
    id: 'socket-A',
    connected: true,
  };

  // Start reconnecting, but keep the DB operation pending.
  const reconnectPromise = coordinator.reconnect(
    socket as Socket,
    'game-1',
    42,
  );

  // Allow authorization and the queued operation to begin.
  await vi.waitFor(() => {
    expect(operations).toContain('reconnect-start');
  });

  socket.connected = false;

  // Alice loses her connection before reconnectPlayer finishes.
  const disconnectPromise = coordinator.disconnect('socket-A');

  // The disconnect DB update must wait.
  expect(operations).toEqual(['reconnect-start']);

  // Finish the reconnect DB operation.
  finishReconnect();

  await Promise.all([reconnectPromise, disconnectPromise]);

  expect(operations).toEqual([
    'reconnect-start',
    'reconnect-end',
    'disconnect',
  ]);

  expect(gameService.markDisconnected).toHaveBeenCalledWith(
    'game-1',
    42,
  );
});
it('rejects departed players without binding their socket', async () => {
  const presence = new GamePresenceService();

  const getPlayerState = vi.fn().mockRejectedValue(
    new Error('PLAYER_NOT_ACTIVE'),
  );

  const reconnectPlayer = vi.fn();

  const lifecycle = new GamePresenceLifecycleService(
    {
      getPlayerState,
      reconnectPlayer,
    } as unknown as GameService,
    presence,{} as PrismaService
  );

  const socket = {
    id: 'socket-departed',
    connected: true,
  } as Socket;

  await expect(
    lifecycle.reconnect(socket, 'game-1', 42),
  ).rejects.toThrow('PLAYER_NOT_ACTIVE');

  expect(getPlayerState).toHaveBeenCalledWith('game-1', 42);
  expect(reconnectPlayer).not.toHaveBeenCalled();
  expect(presence.unbindSocket(socket.id)).toBeNull();
});
it('allows terminal game state retrieval without keeping a socket bound', async () => {
  const presence = new GamePresenceService();

  const finalState = {
    gameId: 'game-1',
    phase: 'FINISHED',
    winner: 'DETECTIVES',
  };

  const getPlayerState = vi.fn().mockResolvedValue(finalState);

  const reconnectPlayer = vi.fn().mockRejectedValue(
    new Error('GAME_NOT_ACTIVE'),
  );

  const lifecycle = new GamePresenceLifecycleService(
    {
      getPlayerState,
      reconnectPlayer,
    } as unknown as GameService,
    presence, {} as PrismaService
  );

  const socket = {
    id: 'socket-final',
    connected: true,
  } as Socket;

  const state = await lifecycle.reconnect(socket, 'game-1', 42);

  expect(state).toEqual(finalState);
  expect(presence.unbindSocket(socket.id)).toBeNull();
});
it('does nothing when the room has no game', async () => {
  const presence = new GamePresenceService();
  const getPlayerState = vi.fn();

  const prisma = {
    game: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
  } as unknown as PrismaService;

  const coordinator = new GamePresenceLifecycleService(
    { getPlayerState } as unknown as GameService,
    presence,
    prisma,
  );

  const socket = {
    id: 'socket-A',
    connected: true,
    rooms: new Set(['room-1']),
  } as unknown as Socket;

  await coordinator.reconnectFromRoom(socket, 'room-1', 42);

  expect(prisma.game.findUnique).toHaveBeenCalledWith({
    where: { roomId: 'room-1' },
    select: { id: true },
  });

  expect(getPlayerState).not.toHaveBeenCalled();
});

it('restores presence when the room has an existing game', async () => {
  const presence = new GamePresenceService();

  const state = {
    gameId: 'game-1',
    phase: 'DISCUSSION',
  };

  const gameService = {
    getPlayerState: vi.fn().mockResolvedValue(state),
    reconnectPlayer: vi.fn().mockResolvedValue(state),
  } as unknown as GameService;

  const prisma = {
    game: {
      findUnique: vi.fn().mockResolvedValue({ id: 'game-1' }),
    },
  } as unknown as PrismaService;

  const coordinator = new GamePresenceLifecycleService(
    gameService,
    presence,
    prisma,
  );

  const socket = {
    id: 'socket-A',
    connected: true,
    rooms: new Set(['room-1']),
  } as unknown as Socket;

  await coordinator.reconnectFromRoom(socket, 'room-1', 42);

  expect(gameService.getPlayerState).toHaveBeenCalledWith(
    'game-1',
    42,
  );

  expect(gameService.reconnectPlayer).toHaveBeenCalledWith(
    'game-1',
    42,
  );
});

it('does not restore presence if the socket disconnects during lookup', async () => {
  const presence = new GamePresenceService();

  const socket = {
    id: 'socket-A',
    connected: true,
    rooms: new Set(['room-1']),
  };

  const gameService = {
    getPlayerState: vi.fn(),
    reconnectPlayer: vi.fn(),
  } as unknown as GameService;

  const prisma = {
    game: {
      findUnique: vi.fn().mockImplementation(async () => {
        socket.connected = false;
        return { id: 'game-1' };
      }),
    },
  } as unknown as PrismaService;

  const coordinator = new GamePresenceLifecycleService(
    gameService,
    presence,
    prisma,
  );

  await coordinator.reconnectFromRoom(
    socket as unknown as Socket,
    'room-1',
    42,
  );

  expect(gameService.getPlayerState).not.toHaveBeenCalled();
  expect(gameService.reconnectPlayer).not.toHaveBeenCalled();
});

it('binds an authorized socket when a game starts', async () => {
  const presence = new GamePresenceService();

  const canReceiveGameEvents = vi.fn().mockResolvedValue(true);

  const lifecycle = new GamePresenceLifecycleService(
    { canReceiveGameEvents } as unknown as GameService,
    presence,
    {} as PrismaService,
  );

  const socket = {
    id: 'socket-A',
    connected: true,
    rooms: new Set(['room-1']),
  } as unknown as Socket;

  await lifecycle.bindStartedGameSocket(socket, 'room-1', 'game-1', 42);

  expect(canReceiveGameEvents).toHaveBeenCalledWith('game-1', 42);

  expect(presence.unbindSocket('socket-A')).toEqual({
    gameId: 'game-1',
    userId: 42,
    lastSocket: true,
  });
});

it('does not bind an unauthorized game participant', async () => {
  const presence = new GamePresenceService();

  const lifecycle = new GamePresenceLifecycleService(
    {
      canReceiveGameEvents: vi.fn().mockResolvedValue(false),
    } as unknown as GameService,
    presence,
    {} as PrismaService,
  );

  const socket = {
    id: 'socket-unauthorized',
    connected: true,
    rooms: new Set(['room-1']),
  } as unknown as Socket;

  await lifecycle.bindStartedGameSocket(socket, 'room-1', 'game-1', 99);

  expect(presence.unbindSocket(socket.id)).toBeNull();
});

it('does not bind a socket that disconnects during authorization', async () => {
  const presence = new GamePresenceService();

  const socket = {
    id: 'socket-A',
    connected: true,
    rooms: new Set(['room-1']),
  };

  const lifecycle = new GamePresenceLifecycleService(
    {
      canReceiveGameEvents: vi.fn().mockImplementation(async () => {
        socket.connected = false;
        return true;
      }),
    } as unknown as GameService,
    presence,
    {} as PrismaService,
  );

  await lifecycle.bindStartedGameSocket(
    socket as unknown as Socket,
    'room-1',
    'game-1',
    42,
  );

  expect(presence.unbindSocket(socket.id)).toBeNull();
});

it('restores DB status when game-start binding races with reconnect', async () => {
  const presence = new GamePresenceService();

  // Alice's original socket is already tracked.
  presence.bindSocket('game-1', 42, 'old-socket');

  let finishDisconnect!: () => void;

  const disconnectPending = new Promise<void>((resolve) => {
    finishDisconnect = resolve;
  });

  let connectionStatus: 'CONNECTED' | 'DISCONNECTED' = 'CONNECTED';

  const gameService = {
    getPlayerState: vi.fn().mockResolvedValue({
      gameId: 'game-1',
      phase: 'DISCUSSION',
    }),

    canReceiveGameEvents: vi.fn().mockResolvedValue(true),

    markDisconnected: vi.fn().mockImplementation(async () => {
      await disconnectPending;
      connectionStatus = 'DISCONNECTED';
    }),

    reconnectPlayer: vi.fn().mockImplementation(async () => {
      connectionStatus = 'CONNECTED';

      return {
        gameId: 'game-1',
        phase: 'DISCUSSION',
      };
    }),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
  );

  const newSocket = {
    id: 'new-socket',
    connected: true,
    rooms: new Set(['room-1']),
  } as unknown as Socket;

  // 1. Old socket disconnects; DB update remains pending.
  const disconnect = lifecycle.disconnect('old-socket');

  // 2. Game-start listener queues a new socket binding.
  const gameStartBinding = lifecycle.bindStartedGameSocket(
    newSocket,
    'room-1',
    'game-1',
    42,
  );

  // 3. Room restoration also requests reconnection.
  const reconnect = lifecycle.reconnect(
    newSocket,
    'game-1',
    42,
  );

  // 4. Release the pending disconnect.
  finishDisconnect();

  await Promise.all([
    disconnect,
    gameStartBinding,
    reconnect,
  ]);

  // The player has a connected socket.
  expect(presence.unbindSocket('new-socket')).toEqual({
    gameId: 'game-1',
    userId: 42,
    lastSocket: true,
  });

  // The database must agree with socket presence.
  expect(connectionStatus).toBe('CONNECTED');

  expect(gameService.reconnectPlayer).toHaveBeenCalledWith(
    'game-1',
    42,
  );
});

it('preserves existing tabs when a new socket reconnection fails', async () => {
  const presence = new GamePresenceService();

  // Alice already has one connected tab.
  presence.bindSocket('game-1', 42, 'tab-A');

  const gameService = {
    getPlayerState: vi.fn().mockResolvedValue({
      gameId: 'game-1',
      phase: 'DISCUSSION',
    }),
    reconnectPlayer: vi.fn().mockRejectedValue(
      new Error('DATABASE_ERROR'),
    ),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
  );

  const newSocket = {
    id: 'tab-B',
    connected: true,
  } as Socket;

  await expect(
    lifecycle.reconnect(newSocket, 'game-1', 42),
  ).rejects.toThrow('DATABASE_ERROR');

  // The failed new socket was rolled back.
  expect(presence.unbindSocket('tab-B')).toBeNull();

  // Alice's original tab remains registered.
  expect(presence.unbindSocket('tab-A')).toEqual({
    gameId: 'game-1',
    userId: 42,
    lastSocket: true,
  });

  expect(gameService.reconnectPlayer).toHaveBeenCalledOnce();
});

it('preserves an existing socket binding if reconnect fails', async () => {
  const presence = new GamePresenceService();

  presence.bindSocket('game-1', 42, 'tab-A');

  const gameService = {
    getPlayerState: vi.fn().mockResolvedValue({
      gameId: 'game-1',
      phase: 'DISCUSSION',
    }),
    reconnectPlayer: vi.fn().mockRejectedValue(
      new Error('DATABASE_ERROR'),
    ),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
  );

  const socket = {
    id: 'tab-A',
    connected: true,
  } as Socket;

  await expect(
    lifecycle.reconnect(socket, 'game-1', 42),
  ).rejects.toThrow('DATABASE_ERROR');

  // The binding existed before reconnect(), so it remains.
  expect(presence.unbindSocket('tab-A')).toEqual({
    gameId: 'game-1',
    userId: 42,
    lastSocket: true,
  });
});

it('cleans up a socket that disconnects during a failed reconnect', async () => {
  const presence = new GamePresenceService();

  let failReconnect!: (error: Error) => void;

  const reconnectPending = new Promise<unknown>((_resolve, reject) => {
    failReconnect = reject;
  });

  let reconnectStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    reconnectStarted = resolve;
  });

  const gameService = {
    getPlayerState: vi.fn().mockResolvedValue({
      gameId: 'game-1',
      phase: 'DISCUSSION',
    }),

    reconnectPlayer: vi.fn().mockImplementation(() => {
      reconnectStarted();
      return reconnectPending;
    }),

    markDisconnected: vi.fn().mockResolvedValue(undefined),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
  );

  const socket = {
    id: 'socket-A',
    connected: true,
  } as Socket;

  // Start reconnecting.
  const reconnect = lifecycle.reconnect(socket, 'game-1', 42);

  // Wait until reconnectPlayer() has actually started.
  await started;

  // The socket closes while the database operation is pending.
  socket.connected = false;
  const disconnect = lifecycle.disconnect(socket.id);

  // The database operation fails.
  failReconnect(new Error('DATABASE_ERROR'));

  await expect(reconnect).rejects.toThrow('DATABASE_ERROR');
  await disconnect;

  // No stale socket mapping remains.
  expect(presence.unbindSocket(socket.id)).toBeNull();

  // A rejected reconnect must not block subsequent queued operations.
  expect(gameService.markDisconnected).toHaveBeenCalledWith(
    'game-1',
    42,
  );
});
it('prevents a delayed reconnect from binding after game.ended', async () => {
  const presence = new GamePresenceService();
  const gameEvents = new GameEventsService();

  let finishAuthorization!: (state: any) => void;

  // Simulate a database operation that has not finished.
  const pendingAuthorization = new Promise<any>((resolve) => {
    finishAuthorization = resolve;
  });

  const gameService = {
    getPlayerState: vi.fn().mockReturnValue(pendingAuthorization),
    reconnectPlayer: vi.fn(),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    gameEvents,
  );

  lifecycle.onModuleInit();

  const socket = {
    id: 'socket-A',
    connected: true,
  } as Socket;

  // Alice begins reconnecting.
  const reconnectPromise = lifecycle.reconnect(
    socket,
    'game-1',
    42,
  );

  // The game ends while Alice awaits the database.
  await gameEvents.publish({
    name: 'game.ended',
    roomId: 'room-1',
    payload: {
      gameId: 'game-1',
      roomId: 'room-1',
      status: 'TERMINATED',
      winner: null,
      reason: 'SPY_DEPARTED',
      endedAt: new Date().toISOString(),
    },
  });

  // The database finally responds.
  finishAuthorization({
    gameId: 'game-1',
    phase: 'TERMINATED',
  });

  // The old reconnect must not create a binding.
  await expect(reconnectPromise).resolves.toMatchObject({
    gameId: 'game-1',
    phase: 'TERMINATED',
  });

  expect(
    presence.isBound('socket-A', 'game-1', 42),
  ).toBe(false);

  expect(gameService.reconnectPlayer).not.toHaveBeenCalled();

  lifecycle.onModuleDestroy();
});

it('does not restore a binding after termination while reconnect is queued', async () => {
  const presence = new GamePresenceService();
  const gameEvents = new GameEventsService();

  presence.bindSocket('game-1', 42, 'old-socket');

  let finishDisconnect!: () => void;

  const disconnectPending = new Promise<void>((resolve) => {
    finishDisconnect = resolve;
  });

  const gameService = {
    markDisconnected: vi.fn().mockImplementation(
      async () => {
        await disconnectPending;
      },
    ),

  getPlayerState: vi.fn()
    .mockResolvedValueOnce({
      gameId: 'game-1',
      phase: 'DISCUSSION',
    })
    .mockResolvedValue({
      gameId: 'game-1',
      phase: 'TERMINATED',
    }),

    reconnectPlayer: vi.fn(),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    gameEvents,
  );

  lifecycle.onModuleInit();

  // The old connection closes. Its database update is pending.
  const disconnectPromise = lifecycle.disconnect('old-socket');

  await vi.waitFor(() => {
    expect(gameService.markDisconnected).toHaveBeenCalledOnce();
  });

  const newSocket = {
    id: 'new-socket',
    connected: true,
  } as Socket;

  // New connection starts reconnection.
  const reconnectPromise = lifecycle.reconnect(
    newSocket,
    'game-1',
    42,
  );

  // Allow authorization to resolve and reconnect to enter the queue.
  await Promise.resolve();
  await Promise.resolve();

  // Reconnect must not have reached the database update.
  expect(gameService.reconnectPlayer).not.toHaveBeenCalled();

  // The game terminates while the reconnect waits.
  await gameEvents.publish({
    name: 'game.ended',
    roomId: 'room-1',
    payload: {
      gameId: 'game-1',
      roomId: 'room-1',
      status: 'TERMINATED',
      winner: null,
      reason: 'SPY_DEPARTED',
      endedAt: new Date().toISOString(),
    },
  });

  // Complete the pending disconnect operation.
  finishDisconnect();

  await disconnectPromise;

  // The queued reconnect cannot recreate a binding.
  await expect(reconnectPromise).resolves.toMatchObject({
    gameId: 'game-1',
    phase: 'TERMINATED',
  });

  expect(
    presence.isBound('new-socket', 'game-1', 42),
  ).toBe(false);

  expect(gameService.reconnectPlayer).not.toHaveBeenCalled();

  lifecycle.onModuleDestroy();
});
it('prevents a delayed reconnect after player departure', async () => {
  const presence = new GamePresenceService();
  const gameEvents = new GameEventsService();

  let finishAuthorization!: (state: any) => void;

  const pendingAuthorization = new Promise<any>((resolve) => {
    finishAuthorization = resolve;
  });

  const gameService = {
    getPlayerState: vi.fn().mockReturnValue(pendingAuthorization),
    reconnectPlayer: vi.fn(),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    gameEvents,
  );

  lifecycle.onModuleInit();

  const socket = {
    id: 'alice-socket',
    connected: true,
  } as Socket;

  // 1. Alice begins reconnecting.
  const reconnectPromise = lifecycle.reconnect(
    socket,
    'game-1',
    42,
  );

  // 2. M1 announces that Alice permanently departed.
  await gameEvents.publish({
    name: 'game.player_updated',
    roomId: 'room-1',
    payload: {
      gameId: 'game-1',
      userId: 42,
      participationStatus: 'DEPARTED',
    },
  });

  // 3. Alice's earlier database request finishes.
  finishAuthorization({
    gameId: 'game-1',
    phase: 'DISCUSSION',
  });

  // 4. Alice must not regain presence.
  await expect(reconnectPromise).rejects.toThrow(
    'PLAYER_NOT_ACTIVE',
  );

  expect(
    presence.isBound('alice-socket', 'game-1', 42),
  ).toBe(false);

  expect(gameService.reconnectPlayer).not.toHaveBeenCalled();

  lifecycle.onModuleDestroy();
});
it('marks missing participants disconnected without affecting connected players', async () => {
  const presence = new GamePresenceService();

  // Alice has a registered game socket.
  presence.bindSocket('game-1', 42, 'alice-socket');

  // Bob (55) and Charlie (77) have no registered sockets.
  const gameService = {
    getGamePresenceParticipantIds: vi.fn()
      .mockResolvedValue([42, 55, 77]),
    markDisconnected: vi.fn().mockResolvedValue(undefined),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    new GameEventsService(),
  );

  await lifecycle.reconcileStartedGameParticipants('game-1');

  expect(
    gameService.getGamePresenceParticipantIds,
  ).toHaveBeenCalledWith('game-1');

  // Alice is connected, so we leave her database status alone.
  expect(gameService.markDisconnected).not.toHaveBeenCalledWith(
    'game-1',
    42,
  );

  // Bob and Charlie are missing.
  expect(gameService.markDisconnected).toHaveBeenCalledWith(
    'game-1',
    55,
  );

  expect(gameService.markDisconnected).toHaveBeenCalledWith(
    'game-1',
    77,
  );

  expect(gameService.markDisconnected).toHaveBeenCalledTimes(2);
});

it('serializes a reconnect behind an in-progress reconciliation', async () => {
  const presence = new GamePresenceService();

  let finishDisconnect!: () => void;

  const pendingDisconnect = new Promise<void>((resolve) => {
    finishDisconnect = resolve;
  });

  const operations: string[] = [];

  const gameService = {
    markDisconnected: vi.fn().mockImplementation(async () => {
      operations.push('disconnect-start');
      await pendingDisconnect;
      operations.push('disconnect-end');
    }),
    getPlayerState: vi.fn().mockResolvedValue({
      gameId: 'game-1',
      phase: 'DISCUSSION',
    }),
    reconnectPlayer: vi.fn().mockImplementation(async () => {
      operations.push('reconnect');
      return { gameId: 'game-1', phase: 'DISCUSSION' };
    }),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    new GameEventsService(),
  );

  // Start reconciliation. The database update is held pending.
  const reconciliation =
    lifecycle.reconcileMissingPlayer('game-1', 42);

  // Alice reconnects while the reconciliation is in progress.
  const socket = {
    id: 'alice-socket',
    connected: true,
  } as Socket;

  const reconnection = lifecycle.reconnect(socket, 'game-1', 42);

  // Allow the previously started disconnect operation to finish.
  finishDisconnect();

  await Promise.all([reconciliation, reconnection]);

  expect(operations).toEqual([
    'disconnect-start',
    'disconnect-end',
    'reconnect',
  ]);

  expect(
    presence.isBound('alice-socket', 'game-1', 42),
  ).toBe(true);
});

it('retries a transient disconnect failure and eventually succeeds', async () => {
  const presence = new GamePresenceService();

  presence.bindSocket('game-1', 42, 'alice-socket');

  const gameService = {
    markDisconnected: vi.fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('Database unavailable'), {
          code: 'P1001',
        }),
      )
      .mockResolvedValueOnce(undefined),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    new GameEventsService(),
  );

  await lifecycle.disconnect('alice-socket');

  // First attempt fails, second attempt succeeds.
  expect(gameService.markDisconnected).toHaveBeenCalledTimes(2);

  // Alice no longer has a tracked game socket.
  expect(
    presence.hasConnectedSockets('game-1', 42),
  ).toBe(false);
});

it('stops disconnect retries after three transient failures', async () => {
  const presence = new GamePresenceService();

  presence.bindSocket('game-1', 42, 'alice-socket');

  const databaseError = Object.assign(
    new Error('Database unavailable'),
    { code: 'P1001' },
  );

  const gameService = {
    markDisconnected: vi.fn().mockRejectedValue(databaseError),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    new GameEventsService(),
  );

  await expect(
    lifecycle.disconnect('alice-socket'),
  ).rejects.toThrow('Database unavailable');

  // The retry helper must stop after three attempts.
  expect(gameService.markDisconnected).toHaveBeenCalledTimes(3);

  // The original socket was removed despite the DB failure.
  expect(
    presence.hasConnectedSockets('game-1', 42),
  ).toBe(false);
});
it('does not retry permanent gameplay errors', async () => {
  const presence = new GamePresenceService();

  presence.bindSocket('game-1', 42, 'alice-socket');

  const gameService = {
    markDisconnected: vi.fn().mockRejectedValue(
      new Error('PLAYER_NOT_ACTIVE'),
    ),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    new GameEventsService(),
  );

  await expect(
    lifecycle.disconnect('alice-socket'),
  ).rejects.toThrow('PLAYER_NOT_ACTIVE');

  expect(gameService.markDisconnected).toHaveBeenCalledTimes(1);

  expect(
    presence.hasConnectedSockets('game-1', 42),
  ).toBe(false);
});

it('retries a transient database failure during roster reconciliation', async () => {
  const presence = new GamePresenceService();

  const gameService = {
    markDisconnected: vi.fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('Database temporarily unavailable'), {
          code: 'P1001',
        }),
      )
      .mockResolvedValueOnce(undefined),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    new GameEventsService(),
  );

  // Alice exists in the game roster but has no tracked socket.
  await lifecycle.reconcileMissingPlayer('game-1', 42);

  // First attempt failed; second attempt succeeded.
  expect(gameService.markDisconnected).toHaveBeenCalledTimes(2);

  expect(
    presence.hasConnectedSockets('game-1', 42),
  ).toBe(false);
});

it('retries a transient database failure during reconnection', async () => {
  const presence = new GamePresenceService();

  const expectedState = {
    gameId: 'game-1',
    phase: 'DISCUSSION',
  };

  const gameService = {
    getPlayerState: vi.fn().mockResolvedValue(expectedState),

    reconnectPlayer: vi.fn()
      .mockRejectedValueOnce(
        Object.assign(new Error('Database unavailable'), {
          code: 'P1001',
        }),
      )
      .mockResolvedValueOnce(expectedState),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    new GameEventsService(),
  );

  const socket = {
    id: 'alice-socket',
    connected: true,
  } as Socket;

  const result = await lifecycle.reconnect(
    socket,
    'game-1',
    42,
  );

  // First attempt fails, second attempt succeeds.
  expect(gameService.reconnectPlayer).toHaveBeenCalledTimes(2);

  // The game state is returned to the caller.
  expect(result).toEqual(expectedState);

  // Alice's socket remains bound after successful recovery.
  expect(
    presence.isBound('alice-socket', 'game-1', 42),
  ).toBe(true);
});
it('removes a new socket binding when reconnect retries are exhausted', async () => {
  const presence = new GamePresenceService();

  const databaseError = Object.assign(
    new Error('Database unavailable'),
    { code: 'P1001' },
  );

  const gameService = {
    getPlayerState: vi.fn().mockResolvedValue({
      gameId: 'game-1',
      phase: 'DISCUSSION',
    }),
    reconnectPlayer: vi.fn().mockRejectedValue(databaseError),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    new GameEventsService(),
  );

  const socket = {
    id: 'alice-socket',
    connected: true,
  } as Socket;

  await expect(
    lifecycle.reconnect(socket, 'game-1', 42),
  ).rejects.toThrow('Database unavailable');

  expect(gameService.reconnectPlayer).toHaveBeenCalledTimes(3);

  // The failed reconnect must not leave a stale binding.
  expect(
    presence.isBound('alice-socket', 'game-1', 42),
  ).toBe(false);
});
it('cancels reconnect retries after a player departs', async () => {
  const presence = new GamePresenceService();
  const gameEvents = new GameEventsService();

  const state = {
    gameId: 'game-1',
    phase: 'DISCUSSION',
  };

  const gameService = {
    getPlayerState: vi.fn().mockResolvedValue(state),
    reconnectPlayer: vi.fn().mockImplementation(async () => {
      // Simulate M1 publishing a departure while
      // the first reconnect attempt is in progress.
      await gameEvents.publish({
        name: 'game.player_updated',
        roomId: 'room-1',
        payload: {
          gameId: 'game-1',
          userId: 42,
          participationStatus: 'DEPARTED',
        },
      });

      throw Object.assign(
        new Error('Database unavailable'),
        { code: 'P1001' },
      );
    }),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
    gameEvents,
  );

  lifecycle.onModuleInit();

  const socket = {
    id: 'alice-socket',
    connected: true,
  } as Socket;

  try {
    await expect(
      lifecycle.reconnect(socket, 'game-1', 42),
    ).rejects.toThrow('GAME_PRESENCE_INVALIDATED');

    // Departure invalidates the binding, so the retry must stop.
    expect(gameService.reconnectPlayer).toHaveBeenCalledTimes(1);

    expect(
      presence.isBound('alice-socket', 'game-1', 42),
    ).toBe(false);
  } finally {
    lifecycle.onModuleDestroy();

  }
});

it.each(['FINISHED', 'TERMINATED'] as const)(
  'returns authorized %s state after clearGame without rebinding',
  async (phase) => {
    const presence = new GamePresenceService();

    const finalState = {
      gameId: 'game-1',
      phase,
      finalResult: {
        gameId: 'game-1',
        status: phase,
      },
    };

    const gameService = {
      getPlayerState: vi.fn().mockResolvedValue(finalState),
      reconnectPlayer: vi.fn(),
    } as unknown as GameService;

    const lifecycle = new GamePresenceLifecycleService(
      gameService,
      presence,
      {} as PrismaService,
    );

    const socket = {
      id: 'socket-A',
      connected: true,
    } as Socket;

    // The socket was originally associated with the game.
    presence.bindSocket('game-1', 42, socket.id);

    // Game finishes: all old bindings are removed.
    presence.clearGame('game-1');

    // Frontend asks for its final result.
    const result = await lifecycle.reconnect(
      socket,
      'game-1',
      42,
    );

    expect(result).toEqual(finalState);

    // Authorization still goes through GameService.
    expect(gameService.getPlayerState).toHaveBeenCalledWith(
      'game-1',
      42,
    );

    // Terminal games must never trigger reconnection.
    expect(gameService.reconnectPlayer).not.toHaveBeenCalled();

    // No old binding may be recreated.
    expect(
      presence.isBound(socket.id, 'game-1', 42),
    ).toBe(false);
  },
);

it('returns the latest terminal state when the game ends during reconnectPlayer', async () => {
  const presence = new GamePresenceService();

  const activeState = {
    gameId: 'game-1',
    phase: 'DISCUSSION',
  };

  const terminalState = {
    gameId: 'game-1',
    phase: 'FINISHED',
    finalResult: { status: 'FINISHED', winner: 'DETECTIVES' },
  };

  let finishReconnect!: (value: typeof activeState) => void;

  const pendingReconnect = new Promise<typeof activeState>((resolve) => {
    finishReconnect = resolve;
  });

  let notifyStarted!: () => void;

  const started = new Promise<void>((resolve) => {
    notifyStarted = resolve;
  });

  const getPlayerState = vi.fn()
    .mockResolvedValueOnce(activeState)
    .mockResolvedValue(terminalState);

  const reconnectPlayer = vi.fn().mockImplementation(() => {
    notifyStarted();
    return pendingReconnect;
  });

  const lifecycle = new GamePresenceLifecycleService(
    { getPlayerState, reconnectPlayer } as unknown as GameService,
    presence,
    {} as PrismaService,
  );

  const socket = {
    id: 'socket-A',
    connected: true,
  } as Socket;

  const reconnectPromise = lifecycle.reconnect(socket, 'game-1', 42);

  await started;

  expect(presence.isBound('socket-A', 'game-1', 42)).toBe(true);

  // Completion invalidates the socket while reconnectPlayer is pending.
  presence.clearGame('game-1');

  // The pending operation returns an outdated active state.
  finishReconnect(activeState);

  await expect(reconnectPromise).resolves.toEqual(terminalState);

  expect(getPlayerState).toHaveBeenCalledTimes(2);
  expect(presence.isBound('socket-A', 'game-1', 42)).toBe(false);
});
it('allows the same socket to join a second game after the first ends', async () => {
  const presence = new GamePresenceService();

  const gameService = {
    getPlayerState: vi.fn().mockImplementation(async (gameId: string) => ({
      gameId,
      phase: 'DISCUSSION',
    })),
    reconnectPlayer: vi.fn().mockImplementation(async (gameId: string) => ({
      gameId,
      phase: 'DISCUSSION',
    })),
  } as unknown as GameService;

  const lifecycle = new GamePresenceLifecycleService(
    gameService,
    presence,
    {} as PrismaService,
  );

  const socket = {
    id: 'same-socket',
    connected: true,
  } as Socket;

  await lifecycle.reconnect(socket, 'game-1', 42);

  expect(presence.isBound(socket.id, 'game-1', 42)).toBe(true);

  presence.clearGame('game-1');

  expect(presence.isBound(socket.id, 'game-1', 42)).toBe(false);

  const secondState = await lifecycle.reconnect(socket, 'game-2', 42);

  expect(secondState).toMatchObject({
    gameId: 'game-2',
    phase: 'DISCUSSION',
  });

  expect(presence.isBound(socket.id, 'game-2', 42)).toBe(true);
  expect(presence.isBound(socket.id, 'game-1', 42)).toBe(false);
});

it.each([
  'PLAYER_NOT_ACTIVE',
  'NOT_GAME_PARTICIPANT',
] as const)(
  'preserves GameService authorization rejection: %s',
  async (errorCode) => {
    const presence = new GamePresenceService();

    const gameService = {
      getPlayerState: vi.fn().mockRejectedValue(
        new Error(errorCode),
      ),
      reconnectPlayer: vi.fn(),
    } as unknown as GameService;

    const lifecycle = new GamePresenceLifecycleService(
      gameService,
      presence,
      {} as PrismaService,
    );

    const socket = {
      id: 'unauthorized-socket',
      connected: true,
    } as Socket;

    await expect(
      lifecycle.reconnect(socket, 'game-1', 42),
    ).rejects.toThrow(errorCode);

    expect(gameService.reconnectPlayer).not.toHaveBeenCalled();
    expect(presence.unbindSocket(socket.id)).toBeNull();
  },
);
it('reconciles eligible players in non-terminal games after restart', async () => {
  // Simulate a freshly restarted backend.
  const presence = new GamePresenceService();

  const prisma = {
    game: {
      findMany: vi.fn().mockResolvedValue([
        { id: 'game-1' },
        { id: 'game-2' },
      ]),
    },
  };

  const gameService = {
    getGamePresenceParticipantIds: vi.fn()
      .mockImplementation(async (gameId: string) =>
        gameId === 'game-1' ? [42, 55] : [77],
      ),
    markDisconnected: vi.fn().mockResolvedValue(undefined),
  };

  const lifecycle = new GamePresenceLifecycleService(
    gameService as unknown as GameService,
    presence,
    prisma as unknown as PrismaService,
    new GameEventsService(),
  );

  await lifecycle.reconcileActiveGamesOnStartup();

  expect(prisma.game.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        phase: {
          notIn: ['FINISHED', 'TERMINATED'],
        },
      },
    }),
  );

  expect(gameService.markDisconnected).toHaveBeenCalledTimes(3);

  expect(gameService.markDisconnected)
    .toHaveBeenCalledWith('game-1', 42);

  expect(gameService.markDisconnected)
    .toHaveBeenCalledWith('game-1', 55);

  expect(gameService.markDisconnected)
    .toHaveBeenCalledWith('game-2', 77);
});

it('propagates startup reconciliation failures', async () => {
  const presence = new GamePresenceService();

  const prisma = {
    game: {
      findMany: vi.fn().mockResolvedValue([
        { id: 'game-1' },
      ]),
    },
  };

  const gameService = {
    getGamePresenceParticipantIds: vi.fn()
      .mockResolvedValue([42]),
    markDisconnected: vi.fn()
      .mockRejectedValue(new Error('DATABASE_UNAVAILABLE')),
  };

  const lifecycle = new GamePresenceLifecycleService(
    gameService as unknown as GameService,
    presence,
    prisma as unknown as PrismaService,
    new GameEventsService(),
  );

  await expect(
    lifecycle.reconcileActiveGamesOnStartup(),
  ).rejects.toThrow('GAME_PRESENCE_RECONCILIATION_FAILED');

  expect(gameService.markDisconnected)
    .toHaveBeenCalledWith('game-1', 42);
});


  it('releases terminal protection after permanent game deletion', async () => {
    const presence = new GamePresenceService();
    const events = new GameEventsService();

    const lifecycle = new GamePresenceLifecycleService(
      {} as GameService,
      presence,
      {} as PrismaService,
      events,
    );

    lifecycle.onModuleInit();

    presence.bindSocket('game-1', 42, 'socket-A');

    await events.publish({
      name: 'game.ended',
      roomId: 'room-1',
      payload: {
        gameId: 'game-1',
      } as never,
    });

    // The game has ended, but remains protected.
    expect(() =>
      presence.bindSocket('game-1', 42, 'socket-B'),
    ).toThrow('GAME_NOT_ACTIVE');

    await events.publish({
      name: 'game.deleted',
      roomId: 'room-1',
      payload: { gameId: 'game-1' },
    });

    const terminalGames = (
      presence as unknown as {
        terminalGames: Set<string>;
      }
    ).terminalGames;

    expect(terminalGames.has('game-1')).toBe(false);
    expect(presence.isBound('socket-A', 'game-1', 42)).toBe(false);

    lifecycle.onModuleDestroy();
  });

it('keeps terminal protection until pending authorization finishes', async () => {
  const presence = new GamePresenceService();
  const events = new GameEventsService();

  let finishAuthorization!: () => void;

  const authorizationPending = new Promise<void>((resolve) => {
    finishAuthorization = resolve;
  });

  const gameService = {
    getPlayerState: vi.fn().mockImplementation(async () => {
      await authorizationPending;

      // Simulate an authorization result read before deletion.
      return {
        gameId: 'game-1',
        phase: 'DISCUSSION',
      };
    }),
    reconnectPlayer: vi.fn(),
  };

  const lifecycle = new GamePresenceLifecycleService(
    gameService as unknown as GameService,
    presence,
    {} as PrismaService,
    events,
  );

  lifecycle.onModuleInit();

  const socket = {
    id: 'alice-socket',
    connected: true,
  } as Socket;

  // Alice starts reconnecting before the game is deleted.
  const reconnectPromise = lifecycle.reconnect(
    socket,
    'game-1',
    42,
  );

  await events.publish({
    name: 'game.deleted',
    roomId: 'room-1',
    payload: { gameId: 'game-1' },
  });

  const terminalGames = (
    presence as unknown as {
      terminalGames: Set<string>;
    }
  ).terminalGames;

  // The old operation is still pending, so protection remains.
  expect(terminalGames.has('game-1')).toBe(true);

  // Authorization finishes after deletion.
  finishAuthorization();

  await expect(reconnectPromise).rejects.toThrow(
    'GAME_NOT_ACTIVE',
  );

  // Cleanup happens once the last tracked operation finishes.
  expect(terminalGames.has('game-1')).toBe(false);

  expect(
    presence.isBound('alice-socket', 'game-1', 42),
  ).toBe(false);

  expect(gameService.reconnectPlayer).not.toHaveBeenCalled();

  lifecycle.onModuleDestroy();
});

it('prevents game-start binding after permanent deletion', async () => {
  const presence = new GamePresenceService();
  const events = new GameEventsService();

  let finishAuthorization!: () => void;

  const pendingAuthorization = new Promise<void>((resolve) => {
    finishAuthorization = resolve;
  });

  const gameService = {
    canReceiveGameEvents: vi.fn().mockImplementation(async () => {
      await pendingAuthorization;
      return true;
    }),
  };

  const lifecycle = new GamePresenceLifecycleService(
    gameService as unknown as GameService,
    presence,
    {} as PrismaService,
    events,
  );

  lifecycle.onModuleInit();

  const socket = {
    id: 'alice-socket',
    connected: true,
    rooms: new Set(['room-1']),
  } as unknown as Socket;

  const binding = lifecycle.bindStartedGameSocket(
    socket,
    'room-1',
    'game-1',
    42,
  );

  await events.publish({
    name: 'game.deleted',
    roomId: 'room-1',
    payload: { gameId: 'game-1' },
  });

  // The game must remain protected during authorization.
  finishAuthorization();

  await expect(binding).rejects.toThrow('GAME_NOT_ACTIVE');

  expect(
    presence.isBound('alice-socket', 'game-1', 42),
  ).toBe(false);

  const terminalGames = (
    presence as unknown as {
      terminalGames: Set<string>;
    }
  ).terminalGames;

  // Memory is released after the pending operation completes.
  expect(terminalGames.has('game-1')).toBe(false);

  lifecycle.onModuleDestroy();
});

it('prevents game-start binding after permanent deletion', async () => {
  const presence = new GamePresenceService();
  const events = new GameEventsService();

  let finishAuthorization!: () => void;

  const pendingAuthorization = new Promise<void>((resolve) => {
    finishAuthorization = resolve;
  });

  const gameService = {
    canReceiveGameEvents: vi.fn().mockImplementation(async () => {
      await pendingAuthorization;
      return true;
    }),
  };

  const lifecycle = new GamePresenceLifecycleService(
    gameService as unknown as GameService,
    presence,
    {} as PrismaService,
    events,
  );

  lifecycle.onModuleInit();

  const socket = {
    id: 'alice-socket',
    connected: true,
    rooms: new Set(['room-1']),
  } as unknown as Socket;

  const binding = lifecycle.bindStartedGameSocket(
    socket,
    'room-1',
    'game-1',
    42,
  );

  await events.publish({
    name: 'game.deleted',
    roomId: 'room-1',
    payload: { gameId: 'game-1' },
  });

  // The game must remain protected during authorization.
  finishAuthorization();

  await expect(binding).rejects.toThrow('GAME_NOT_ACTIVE');

  expect(
    presence.isBound('alice-socket', 'game-1', 42),
  ).toBe(false);

  const terminalGames = (
    presence as unknown as {
      terminalGames: Set<string>;
    }
  ).terminalGames;

  // Memory is released after the pending operation completes.
  expect(terminalGames.has('game-1')).toBe(false);

  lifecycle.onModuleDestroy();
});


it('does not retain terminal state when game.deleted is published during game.ended', async () => {
  const presence = new GamePresenceService();
  const events = new GameEventsService();
  const prisma = {game: {findUnique: vi.fn().mockResolvedValue(null)}
};

  // Simulate RoomsService registering its listener first.
  events.subscribe(async (event) => {
    if (event.name === 'game.ended') {
      // The room was empty, so M4 permanently deleted the game.
      await events.publish({
        name: 'game.deleted',
        roomId: 'room-1',
        payload: { gameId: 'game-1' },
      });
    }
  });


  const lifecycle = new GamePresenceLifecycleService(
    {} as GameService,
    presence,
    prisma as unknown as PrismaService,
    events,
  );

  // M5 registers its listener after RoomsService.
  lifecycle.onModuleInit();

  await events.publish({
    name: 'game.ended',
    roomId: 'room-1',
    payload: {
      gameId: 'game-1',
      roomId: 'room-1',
      status: 'TERMINATED',
      winner: null,
      reason: 'INSUFFICIENT_PLAYERS',
      endedAt: new Date().toISOString(),
    },
  });

  const terminalGames = (
    presence as unknown as {
      terminalGames: Set<string>;
    }
  ).terminalGames;

  // Permanent deletion must not leave stale memory behind.
  expect(terminalGames.has('game-1')).toBe(false);

  lifecycle.onModuleDestroy();
});

it('logs every participant reconciliation failure before throwing', async () => {
  const gameService = {
    getGamePresenceParticipantIds: vi.fn()
      .mockResolvedValue([42, 55, 77]),

    markDisconnected: vi.fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('PLAYER_55_FAILED'))
      .mockRejectedValueOnce(new Error('PLAYER_77_FAILED')),
  };

  const lifecycle = new GamePresenceLifecycleService(
    gameService as unknown as GameService,
    new GamePresenceService(),
    {} as PrismaService,
    new GameEventsService(),
  );

  const errorSpy = vi
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});

  try {
    await expect(
      lifecycle.reconcileStartedGameParticipants('game-1'),
    ).rejects.toThrow(
      'GAME_PRESENCE_RECONCILIATION_FAILED: game-1',
    );

    expect(errorSpy).toHaveBeenCalledTimes(2);

    expect(errorSpy).toHaveBeenCalledWith(
      'Failed to reconcile player 55 in game game-1',
      expect.any(String),
    );

    expect(errorSpy).toHaveBeenCalledWith(
      'Failed to reconcile player 77 in game game-1',
      expect.any(String),
    );
  } finally {
    errorSpy.mockRestore();
  }
});


});