
import {Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy} from '@nestjs/common';
import {PrismaService} from '../prisma/prisma.service.js';

import {GameService} from './game.service.js';
import { GameStartupRecoveryService } from './game-startup-recovery.service.js';

import type {ExpiredGameSnapshot} from './game.service.js';

@Injectable()
export class GameTimerService implements OnApplicationBootstrap, OnModuleDestroy
{
	private readonly logger = new Logger(GameTimerService.name);

	private timer: ReturnType<typeof setInterval> | null = null;
	private isChecking = false;

	private readonly maxConsecutiveFailures = 5;

	private readonly failures = new Map
	<
		string, 
		{
			snapshotKey: string; 
			count: number;
		}
	>();

	constructor( private readonly prisma: PrismaService, private readonly gameService: GameService, private readonly startupRecovery: GameStartupRecoveryService)
	{}

	private isPersistentGameFailure(error: unknown): boolean
	{
		return error instanceof Error && (error.message === "ROUND_NOT_FOUND" || error.message === "NEXT_ROUND_CONFLICT");
	}

	private async handleAdvanceFailure(game: ExpiredGameSnapshot, error: unknown): Promise<void>
	{
		const message = error instanceof Error ? error.message : String(error);
		this.logger.warn(`Could not advance game ${game.id}: ${message}`);
		
		// Temporary or unknown failures must not terminate games
		if (!this.isPersistentGameFailure(error))
		{
			this.failures.delete(game.id);
			return;
		}

		if (game.phaseEndsAt === null)
		{
			this.failures.delete(game.id);
			return;
		}

		// Identify the exact phase, round and deadline
		const snapshotKey = [game.phase, game.currentRoundNumber, game.phaseEndsAt.getTime()].join(":");

		const previous = this.failures.get(game.id);

		const count = previous?.snapshotKey === snapshotKey ? Math.min(previous.count + 1, this.maxConsecutiveFailures) : 1;

		this.failures.set(game.id, {snapshotKey, count});

		if (count < this.maxConsecutiveFailures)
		{
			return;
		}

		try
		{
			const terminated = await this.gameService.terminateGameOnInternalError(game);
			this.failures.delete(game.id);

			if (terminated)
			{
				this.logger.error(`Game ${game.id} terminated after persistent timer failures`);
			}
		}
		catch (terminationError)
		{
			const message = terminationError instanceof Error ? terminationError.message : String(terminationError);
			this.logger.error(`Could not terminate game ${game.id}: ${message}`);
		}
	}

	// Called when the NestJS application has started
	async onApplicationBootstrap(): Promise<void> {
	this.logger.log('Starting game recovery');

	// NestJS waits for this promise during application bootstrap.
	// If recovery fails, bootstrap fails and the timer never starts.
	await this.startupRecovery.recover();

	this.logger.log('Game recovery completed; starting timer');

	// First check only after recovery completes.
	void this.checkExpiredGames();

	this.timer = setInterval(() => {
		void this.checkExpiredGames();
	}, 1000);
	}

	// Called when NestJS shuts down normally
	onModuleDestroy(): void
	{
		if (this.timer !== null)
		{
			clearInterval(this.timer);
			this.timer = null;
		}
		this.failures.clear();
	}

	async checkExpiredGames(): Promise<void>
	{
		// Avoid overlapping checks inside this process
		if (this.isChecking)
		{
			return;
		}

		this.isChecking = true;

		try
		{
			// Find games whose current phase has expired
			const expiredGames = await this.prisma.game.findMany(
			{
				where:
				{
					phase:
					{
						in: ['CLUE_SUBMISSION', 'DISCUSSION', 'VOTING'],
					},
					phaseEndsAt:
					{
						lte: new Date(),
					},
				},
				select:
				{
					id: true,
					phase: true,
					currentRoundNumber: true,
					phaseEndsAt: true
				},

				orderBy:
				{
					phaseEndsAt: 'asc',
				},
				take: 100,
			});

			const expiredIds = new Set(expiredGames.map(game => game.id));

			for (const gameId of this.failures.keys())
			{
				if (!expiredIds.has(gameId))
				{
					this.failures.delete(gameId);
				}
			}

			// Process each expired game
			for (const game of expiredGames)
			{
				// Skip games that have not completed startup recovery
				if (this.startupRecovery.isGameRecoveryPending(game.id))
				{
					this.failures.delete(game.id);
					continue;
				}

				try
				{
					await this.gameService.advancePhaseIfExpired(game.id, Date.now(), game);
					this.failures.delete(game.id);
				}
				catch (error)
				{
					await this.handleAdvanceFailure(game, error);
				}
			}
		}
		catch (error)
		{
			const message = error instanceof Error ? error.message : String(error);
			this.logger.error(`Game timer check failed: ${message}`);
			this.failures.clear();
		}
		finally
		{
			this.isChecking = false;
		}
	}
}
