import { describe, it, expect, vi } from 'vitest';
import type { Socket } from 'socket.io';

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
      presence,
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
      presence,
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
});