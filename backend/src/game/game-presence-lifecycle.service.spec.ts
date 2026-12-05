import { describe, it, expect, vi } from 'vitest';
import type { Socket } from 'socket.io';
import type { PrismaService } from '../prisma/prisma.service.js';
import { GamePresenceService } from './game-presence.service.js';
import { GamePresenceLifecycleService } from './game-presence-lifecycle.service.js';
import type { GameService } from './game.service.js';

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
  } as Socket;

  // Start reconnecting, but keep the DB operation pending.
  const reconnectPromise = coordinator.reconnect(
    socket,
    'game-1',
    42,
  );

  // Allow authorization and the queued operation to begin.
  await vi.waitFor(() => {
    expect(operations).toContain('reconnect-start');
  });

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



});