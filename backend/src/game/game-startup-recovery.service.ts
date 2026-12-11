
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { GameService } from './game.service.js';
import { GamePresenceLifecycleService } from './game-presence-lifecycle.service.js';

@Injectable()
export class GameStartupRecoveryService {
  private readonly logger = new Logger(GameStartupRecoveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gameService: GameService,
    private readonly lifecycle: GamePresenceLifecycleService,
  ) {}

  async recover(): Promise<void> {
    // 1. Discover interrupted games that are still active.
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

    // 2. Extend deadlines before reconciling connections.
    // This protects reconnect validation during startup recovery.
    const recoveryTimeMs = Date.now();

    for (const game of games) {
      await this.gameService.extendDeadlineForRecovery(
        game.id,
        recoveryTimeMs,
      );
    }

    // 3. Reconcile eligible participants using the existing
    // per-player queue and GameService.markDisconnected().
    for (const game of games) {
      await this.lifecycle.reconcileStartedGameParticipants(
        game.id,
      );
    }

    // 4. Refresh the recovery window close to backend readiness.
    // Reconciliation may have consumed part of the initial 30 seconds.
    const readyTimeMs = Date.now();

    for (const game of games) {
      await this.gameService.extendDeadlineForRecovery(
        game.id,
        readyTimeMs,
      );
    }

    this.logger.log(
      `Startup recovery completed for ${games.length} games`,
    );
  }
}
