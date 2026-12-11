
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { GameService } from './game.service.js';
import type { GamePresenceLifecycleService } from './game-presence-lifecycle.service.js';
import { GameStartupRecoveryService } from './game-startup-recovery.service.js';

describe('GameStartupRecoveryService', () => {
  it('extends deadlines before and after reconciling players', async () => {
    const operations: string[] = [];

    const prisma = {
      game: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'game-1' },
        ]),
      },
    };

    const gameService = {
      extendDeadlineForRecovery: vi.fn()
        .mockImplementation(async () => {
          operations.push('extend');
        }),
    };

    const lifecycle = {
      reconcileStartedGameParticipants: vi.fn()
        .mockImplementation(async () => {
          operations.push('reconcile');
        }),
    };

    const recovery = new GameStartupRecoveryService(
      prisma as unknown as PrismaService,
      gameService as unknown as GameService,
      lifecycle as unknown as GamePresenceLifecycleService,
    );

    await recovery.recover();

    expect(operations).toEqual([
      'extend',
      'reconcile',
      'extend',
    ]);

    expect(gameService.extendDeadlineForRecovery)
      .toHaveBeenCalledTimes(2);

    expect(lifecycle.reconcileStartedGameParticipants)
      .toHaveBeenCalledWith('game-1');
  });

  it('stops recovery if deadline extension fails', async () => {
    const prisma = {
        game: {
        findMany: vi.fn().mockResolvedValue([
            { id: 'game-1' },
        ]),
        },
    };

    const gameService = {
        extendDeadlineForRecovery: vi.fn()
        .mockRejectedValue(new Error('DATABASE_UNAVAILABLE')),
    };

    const lifecycle = {
        reconcileStartedGameParticipants: vi.fn(),
    };

    const recovery = new GameStartupRecoveryService(
        prisma as unknown as PrismaService,
        gameService as unknown as GameService,
        lifecycle as unknown as GamePresenceLifecycleService,
    );

    await expect(
        recovery.recover(),
    ).rejects.toThrow('DATABASE_UNAVAILABLE');

    expect(lifecycle.reconcileStartedGameParticipants)
        .not.toHaveBeenCalled();
    });

});
