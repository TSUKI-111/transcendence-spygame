import {
  Injectable,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { GameService } from './game.service.js';
import { GamePresenceLifecycleService } from './game-presence-lifecycle.service.js';

@Injectable()
export class GameStartupRecoveryService implements OnModuleDestroy {
  private readonly logger = new Logger(GameStartupRecoveryService.name);

  private readonly pendingGameIds = new Set<string>();
  private readonly retryDelayMs = 5_000;

  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private startupPromise: Promise<void> | null = null;

  private isRecovering = false;
  private isDestroyed = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gameService: GameService,
    private readonly lifecycle: GamePresenceLifecycleService,
  ) {}

  onModuleDestroy(): void {
    this.isDestroyed = true;

    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  isGameRecoveryPending(gameId: string): boolean {
    return this.pendingGameIds.has(gameId);
  }

  recover(): Promise<void> {
    if (this.isDestroyed) {
      return Promise.reject(new Error('RECOVERY_SERVICE_DESTROYED'));
    }

    // Concurrent callers must await the same startup recovery.
    if (this.startupPromise === null) {
      this.startupPromise = this.recoverOnStartup();
    }

    return this.startupPromise;
  }

  private async recoverOnStartup(): Promise<void> {
    this.isRecovering = true;

    try {
      // Discover interrupted active games.
      const games = await this.prisma.game.findMany({
        where: {
          phase: {
            in: ['CLUE_SUBMISSION', 'DISCUSSION', 'VOTING'],
          },
        },
        select: {
          id: true,
        },
        orderBy: {
          id: 'asc',
        },
      });

      if (this.isDestroyed) {
        return;
      }

      // Register all games before attempting recovery.
      for (const game of games) {
        this.pendingGameIds.add(game.id);
      }

      await this.recoverGames(games);
    } finally {
      this.isRecovering = false;
    }

    // Reached only if startup recovery did not reject.
    this.scheduleRetry();
  }

  private async recoverGames(
    games: { id: string }[],
  ): Promise<void> {
    const failedGameIds = new Set<string>();

    // 1. Extend deadlines before reconciling connections.
    const recoveryTimeMs = Date.now();

    for (const game of games) {
      if (this.isDestroyed) {
        return;
      }

      const success = await this.runRecoveryStage(
        game.id,
        'initial deadline extension',
        () =>
          this.gameService.extendDeadlineForRecovery(
            game.id,
            recoveryTimeMs,
          ),
      );

      if (!success) {
        failedGameIds.add(game.id);
      }
    }

    // 2. Reconcile participants of games that passed stage 1.
    for (const game of games) {
      if (this.isDestroyed) {
        return;
      }

      if (failedGameIds.has(game.id)) {
        continue;
      }

      const success = await this.runRecoveryStage(
        game.id,
        'presence reconciliation',
        () =>
          this.lifecycle.reconcileStartedGameParticipants(game.id),
      );

      if (!success) {
        failedGameIds.add(game.id);
      }
    }

    // Resolve games that no longer require recovery.
    for (const gameId of failedGameIds) {
      if (this.isDestroyed) {
        return;
      }

      await this.clearIfGameNoLongerActive(gameId);
    }

    // 3. Refresh deadlines for successfully reconciled games.
    const finalFailedGameIds = new Set<string>();

    for (const game of games) {
      if (this.isDestroyed) {
        return;
      }

      if (failedGameIds.has(game.id)) {
        continue;
      }

      const success = await this.runRecoveryStage(
        game.id,
        'final deadline extension',
        () =>
          this.gameService.extendDeadlineForRecovery(
            game.id,
            Date.now(),
          ),
      );

      if (success) {
        this.pendingGameIds.delete(game.id);
      } else {
        finalFailedGameIds.add(game.id);
      }
    }

    // Handle games deleted or terminated during the final stage.
    for (const gameId of finalFailedGameIds) {
      if (this.isDestroyed) {
        return;
      }

      await this.clearIfGameNoLongerActive(gameId);
    }

    if (this.isDestroyed) {
      return;
    }

    // Never report successful recovery while PostgreSQL
    // is globally unavailable.
    await this.prisma.$queryRaw`SELECT 1`;

    this.logger.log(
      `Recovery attempt completed: ` +
        `${games.length} games processed, ` +
        `${this.pendingGameIds.size} games still pending`,
    );
  }

  private async runRecoveryStage(
    gameId: string,
    stage: string,
    operation: () => Promise<void>,
  ): Promise<boolean> {
    try {
      await operation();
      return true;
    } catch (error) {
      this.logger.error(
        `Recovery failed for game ${gameId} during ${stage}`,
        error instanceof Error ? error.stack : String(error),
      );

      return false;
    }
  }

  private scheduleRetry(): void {
    if (
      this.isDestroyed ||
      this.isRecovering ||
      this.retryTimer !== null ||
      this.pendingGameIds.size === 0
    ) {
      return;
    }

    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.retryPendingGames();
    }, this.retryDelayMs);
  }

  private async retryPendingGames(): Promise<void> {
    if (
      this.isDestroyed ||
      this.isRecovering ||
      this.pendingGameIds.size === 0
    ) {
      return;
    }

    this.isRecovering = true;

    try {
      const games = Array.from(
        this.pendingGameIds,
        (id) => ({ id }),
      );

      await this.recoverGames(games);
    } catch (error) {
      this.logger.error(
        'Pending game recovery retry failed',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.isRecovering = false;
      this.scheduleRetry();
    }
  }

  private async clearIfGameNoLongerActive(
    gameId: string,
  ): Promise<void> {
    try {
      const game = await this.prisma.game.findUnique({
        where: {
          id: gameId,
        },
        select: {
          phase: true,
        },
      });

      if (
        !game ||
        game.phase === 'FINISHED' ||
        game.phase === 'TERMINATED'
      ) {
        this.pendingGameIds.delete(gameId);

        this.logger.log(
          `Game ${gameId} no longer requires recovery`,
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to verify recovery state for game ${gameId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}