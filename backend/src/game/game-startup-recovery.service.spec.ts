import { Logger } from '@nestjs/common';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type { PrismaService } from '../prisma/prisma.service.js';
import type { GameService } from './game.service.js';
import type { GamePresenceLifecycleService } from './game-presence-lifecycle.service.js';

import { GameStartupRecoveryService } from './game-startup-recovery.service.js';

describe('GameStartupRecoveryService', () => {
  const prisma = {
    game: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    $queryRaw: vi.fn(),
  };

  const gameService = {
    extendDeadlineForRecovery: vi.fn(),
  };

  const lifecycle = {
    reconcileStartedGameParticipants: vi.fn(),
  };

  let recovery: GameStartupRecoveryService;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();

    vi.spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'log')
      .mockImplementation(() => {});

    prisma.game.findMany.mockResolvedValue([
      { id: 'game-1' },
    ]);

    prisma.game.findUnique.mockResolvedValue({
      phase: 'DISCUSSION',
    });

    prisma.$queryRaw.mockResolvedValue([{ result: 1 }]);

    gameService.extendDeadlineForRecovery
      .mockResolvedValue(undefined);

    lifecycle.reconcileStartedGameParticipants
      .mockResolvedValue(undefined);

    recovery = new GameStartupRecoveryService(
      prisma as unknown as PrismaService,
      gameService as unknown as GameService,
      lifecycle as unknown as GamePresenceLifecycleService,
    );
  });

  afterEach(() => {
    recovery.onModuleDestroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('extends deadlines before and after reconciling participants', async () => {
    const operations: string[] = [];

    gameService.extendDeadlineForRecovery
      .mockImplementation(async () => {
        operations.push('extend');

        expect(
          recovery.isGameRecoveryPending('game-1'),
        ).toBe(true);
      });

    lifecycle.reconcileStartedGameParticipants
      .mockImplementation(async () => {
        operations.push('reconcile');
      });

    await recovery.recover();

    expect(operations).toEqual([
      'extend',
      'reconcile',
      'extend',
    ]);

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(false);
  });

  it('uses a fresh timestamp for the final deadline extension', async () => {
    const startTime = Date.now();

    lifecycle.reconcileStartedGameParticipants
      .mockImplementation(async () => {
        vi.setSystemTime(startTime + 15_000);
      });

    await recovery.recover();

    expect(
      gameService.extendDeadlineForRecovery,
    ).toHaveBeenNthCalledWith(
      1,
      'game-1',
      startTime,
    );

    expect(
      gameService.extendDeadlineForRecovery,
    ).toHaveBeenNthCalledWith(
      2,
      'game-1',
      startTime + 15_000,
    );
  });

  it('keeps a game pending when initial deadline extension fails', async () => {
    gameService.extendDeadlineForRecovery
      .mockRejectedValueOnce(
        new Error('EXTENSION_FAILED'),
      );

    await expect(
      recovery.recover(),
    ).resolves.toBeUndefined();

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(true);

    expect(
      lifecycle.reconcileStartedGameParticipants,
    ).not.toHaveBeenCalled();
  });

  it('keeps a game pending when presence reconciliation fails', async () => {
    lifecycle.reconcileStartedGameParticipants
      .mockRejectedValueOnce(
        new Error('RECONCILIATION_FAILED'),
      );

    await recovery.recover();

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(true);

    expect(
      gameService.extendDeadlineForRecovery,
    ).toHaveBeenCalledTimes(1);
  });

  it('keeps a game pending when final deadline extension fails', async () => {
    gameService.extendDeadlineForRecovery
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(
        new Error('FINAL_EXTENSION_FAILED'),
      );

    await recovery.recover();

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(true);
  });

  it('does not let one failed game block other games', async () => {
    prisma.game.findMany.mockResolvedValue([
      { id: 'game-1' },
      { id: 'game-2' },
      { id: 'game-3' },
    ]);

    lifecycle.reconcileStartedGameParticipants
      .mockImplementation(async (gameId: string) => {
        if (gameId === 'game-2') {
          throw new Error('RECONCILIATION_FAILED');
        }
      });

    await recovery.recover();

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(false);

    expect(
      recovery.isGameRecoveryPending('game-2'),
    ).toBe(true);

    expect(
      recovery.isGameRecoveryPending('game-3'),
    ).toBe(false);
  });

  it('retries pending games and removes them after successful recovery', async () => {
    lifecycle.reconcileStartedGameParticipants
      .mockRejectedValueOnce(
        new Error('RECONCILIATION_FAILED'),
      );

    await recovery.recover();

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(true);

    await vi.advanceTimersByTimeAsync(5_000);

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(false);

    expect(
      lifecycle.reconcileStartedGameParticipants,
    ).toHaveBeenCalledTimes(2);

    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not overlap slow recovery retries', async () => {
    let finishRetry!: () => void;

    lifecycle.reconcileStartedGameParticipants
      .mockRejectedValueOnce(
        new Error('RECONCILIATION_FAILED'),
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finishRetry = resolve;
          }),
      );

    await recovery.recover();

    await vi.advanceTimersByTimeAsync(5_000);

    expect(
      lifecycle.reconcileStartedGameParticipants,
    ).toHaveBeenCalledTimes(2);

    // The retry is still running after another 20 seconds.
    await vi.advanceTimersByTimeAsync(20_000);

    expect(
      lifecycle.reconcileStartedGameParticipants,
    ).toHaveBeenCalledTimes(2);

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(true);

    finishRetry();

    await vi.advanceTimersByTimeAsync(0);

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(false);
  });

  it('removes deleted games from pending recovery', async () => {
    gameService.extendDeadlineForRecovery
      .mockRejectedValueOnce(
        new Error('GAME_NOT_FOUND'),
      );

    prisma.game.findUnique.mockResolvedValue(null);

    await recovery.recover();

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(false);

    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['FINISHED', 'TERMINATED'])(
    'removes a %s game from pending recovery',
    async (phase) => {
      lifecycle.reconcileStartedGameParticipants
        .mockRejectedValueOnce(
          new Error('GAME_NOT_ACTIVE'),
        );

      prisma.game.findUnique.mockResolvedValue({
        phase,
      });

      await recovery.recover();

      expect(
        recovery.isGameRecoveryPending('game-1'),
      ).toBe(false);

      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('keeps games pending when their database state cannot be verified', async () => {
    gameService.extendDeadlineForRecovery
      .mockRejectedValueOnce(
        new Error('EXTENSION_FAILED'),
      );

    prisma.game.findUnique.mockRejectedValueOnce(
      new Error('STATE_QUERY_FAILED'),
    );

    await recovery.recover();

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(true);
  });

  it('rejects startup when game discovery fails', async () => {
    prisma.game.findMany.mockRejectedValueOnce(
      new Error('DATABASE_UNAVAILABLE'),
    );

    await expect(
      recovery.recover(),
    ).rejects.toThrow('DATABASE_UNAVAILABLE');

    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects startup when global database connectivity fails', async () => {
    gameService.extendDeadlineForRecovery
      .mockRejectedValueOnce(
        new Error('EXTENSION_FAILED'),
      );

    prisma.game.findUnique.mockRejectedValue(
      new Error('DATABASE_UNAVAILABLE'),
    );

    prisma.$queryRaw.mockRejectedValueOnce(
      new Error('DATABASE_UNAVAILABLE'),
    );

    await expect(
      recovery.recover(),
    ).rejects.toThrow('DATABASE_UNAVAILABLE');

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(true);

    expect(vi.getTimerCount()).toBe(0);
  });

  it('continues retrying after a background database failure', async () => {
    gameService.extendDeadlineForRecovery
      .mockRejectedValueOnce(
        new Error('EXTENSION_FAILED'),
      )
      .mockRejectedValueOnce(
        new Error('DATABASE_UNAVAILABLE'),
      );

    prisma.$queryRaw
      .mockResolvedValueOnce([{ result: 1 }])
      .mockRejectedValueOnce(
        new Error('DATABASE_UNAVAILABLE'),
      );

    await recovery.recover();

    await vi.advanceTimersByTimeAsync(5_000);

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(true);

    await vi.advanceTimersByTimeAsync(5_000);

    expect(
      recovery.isGameRecoveryPending('game-1'),
    ).toBe(false);
  });

  it('shares the same promise between concurrent startup callers', async () => {
    const first = recovery.recover();
    const second = recovery.recover();

    expect(first).toBe(second);

    await Promise.all([first, second]);

    expect(
      prisma.game.findMany,
    ).toHaveBeenCalledTimes(1);

    expect(
      gameService.extendDeadlineForRecovery,
    ).toHaveBeenCalledTimes(2);
  });

  it('cancels scheduled retries during shutdown', async () => {
    lifecycle.reconcileStartedGameParticipants
      .mockRejectedValueOnce(
        new Error('RECONCILIATION_FAILED'),
      );

    await recovery.recover();

    expect(vi.getTimerCount()).toBe(1);

    recovery.onModuleDestroy();

    expect(vi.getTimerCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(20_000);

    expect(
      lifecycle.reconcileStartedGameParticipants,
    ).toHaveBeenCalledTimes(1);
  });
});