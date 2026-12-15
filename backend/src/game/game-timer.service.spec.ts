
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { PrismaService } from '../prisma/prisma.service.js';
import { GameService } from './game.service.js';
import { GameTimerService } from './game-timer.service.js';
import { GameStartupRecoveryService } from './game-startup-recovery.service.js';



describe('GameTimerService', () => {
  let service: GameTimerService;

  const prismaMock = {
    game: {
      findMany: vi.fn(),
    },
  };

  const gameServiceMock = {
    advancePhaseIfExpired: vi.fn(),
  };

  const startupRecoveryMock = {
  recover: vi.fn(),
  isGameRecoveryPending: vi.fn(),
};

  beforeEach(() => {
    prismaMock.game.findMany.mockReset();

    gameServiceMock.advancePhaseIfExpired.mockReset();

    prismaMock.game.findMany.mockResolvedValue([]);

    gameServiceMock.advancePhaseIfExpired
      .mockResolvedValue(true);

    startupRecoveryMock.isGameRecoveryPending.mockReset();
    startupRecoveryMock.isGameRecoveryPending.mockReturnValue(false);
    startupRecoveryMock.recover.mockReset();
    startupRecoveryMock.recover.mockResolvedValue(undefined);

    service = new GameTimerService(
      prismaMock as unknown as PrismaService,
      gameServiceMock as unknown as GameService,
      startupRecoveryMock as unknown as GameStartupRecoveryService,
    );
  });

  it('waits for startup recovery before processing expired games', async () => {
    let finishRecovery!: () => void;

    const recoveryPending = new Promise<void>((resolve) => {
      finishRecovery = resolve;
    });

    startupRecoveryMock.recover.mockReturnValueOnce(
      recoveryPending,
    );

    const bootstrap = service.onApplicationBootstrap();

    // Recovery has started but has not finished.
    expect(startupRecoveryMock.recover).toHaveBeenCalledOnce();

    // Timer must not query expired games yet.
    expect(prismaMock.game.findMany).not.toHaveBeenCalled();

    // Allow startup recovery to complete.
    finishRecovery();
    await bootstrap;

    // Only now may the timer begin processing.
    expect(prismaMock.game.findMany).toHaveBeenCalledOnce();

    // Prevent the test from leaving an interval running.
    service.onModuleDestroy();
  });

  it('does not start the timer when startup recovery fails', async () => {
    startupRecoveryMock.recover.mockRejectedValueOnce(
      new Error('STARTUP_RECOVERY_FAILED'),
    );

    await expect(
      service.onApplicationBootstrap(),
    ).rejects.toThrow('STARTUP_RECOVERY_FAILED');

    expect(startupRecoveryMock.recover).toHaveBeenCalledOnce();

    // No expired game should be processed.
    expect(prismaMock.game.findMany).not.toHaveBeenCalled();

    // No interval should have been created.
    expect((service as unknown as {
      timer: ReturnType<typeof setInterval> | null;
    }).timer).toBeNull();
  });
});
