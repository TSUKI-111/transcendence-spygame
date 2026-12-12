
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';


import { PrismaClient } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GameService } from './game.service.js';
import { GameEventsService } from './game-events.service.js';


const databaseUrl = process.env.INTEGRATION_DATABASE_URL;

// Without a dedicated database URL, skip these tests.
// Normal unit tests can still run without PostgreSQL.
describe.skipIf(!databaseUrl)(
  'Game Engine — PostgreSQL integration',
  () => {
    let prisma: PrismaClient;
    let service: GameService;
    let events: GameEventsService;

    beforeAll(async () => {
      const parsed = new URL(databaseUrl!);

      // Safety: never run these tests against the dev DB.
      if (
        parsed.hostname !== '127.0.0.1' ||
        parsed.port !== '55433' ||
        parsed.pathname !== '/spy_game_integration' ||
        parsed.username !== 'spy_test'
      ) {
        throw new Error('UNSAFE_INTEGRATION_DATABASE');
      }

      const adapter = new PrismaPg({
        connectionString: databaseUrl!,
      });

      prisma = new PrismaClient({ adapter });
      await prisma.$connect();

      events = new GameEventsService();

      service = new GameService(
        prisma as unknown as PrismaService,
        events,
      );
    });

    afterAll(async () => {
      await prisma?.$disconnect();
    });

    // Create real users and a real room.
    // Each test receives its own data.
    async function createFixture(count: number = 3) {
      const tag = randomUUID().replaceAll('-', '');

      const users = [];

      for (let i = 0; i < count; i++) {
        const user = await prisma.user.create({
          data: {
            username: `it_${tag}_${i}`,
            displayName: `Player_${tag.slice(0, 10)}_${i}`,
            email: `it_${tag}_${i}@example.test`,
            passwordHash: 'integration-test-only',
          },
        });

        users.push(user);
      }

      const room = await prisma.room.create({
        data: {
          name: `Integration ${tag}`,
          hostId: users[0].id,
          maxPlayers: count,
          isPrivate: false,
        },
      });

      await prisma.roomPlayer.createMany({
        data: users.map(user => ({
          roomId: room.id,
          userId: user.id,
        })),
      });

      return { users, room };
    }

    // ==========================================
    // TEST 1 — Real game creation
    // ==========================================

    it('persists the game, players and first round', async () => {
      const { users, room } = await createFixture();

      const started = await service.startGame({
        roomId: room.id,
        participantIds: users.map(user => user.id),
      });

      const saved = await prisma.game.findUnique({
        where: { id: started.gameId },
        include: {
          players: true,
          rounds: true,
        },
      });

      expect(saved).not.toBeNull();
      expect(saved?.roomId).toBe(room.id);
      expect(saved?.phase).toBe('CLUE_SUBMISSION');

      expect(saved?.players).toHaveLength(3);
      expect(saved?.rounds).toHaveLength(1);
      expect(saved?.rounds[0].number).toBe(1);

      expect(
        saved?.players.filter(p => p.role === 'SPY')
      ).toHaveLength(1);

      expect(
        saved?.players.filter(p => p.role === 'DETECTIVE')
      ).toHaveLength(2);

      // The Spy must never receive the secret word.
      const spy = saved!.players.find(p => p.role === 'SPY')!;

      const privateState = await service.getPlayerState(
        started.gameId,
        spy.userId,
      );

      expect(privateState).not.toHaveProperty('secretWord');
    });

    // ==========================================
    // TEST 2 — Atomic game creation
    // ==========================================

    it('does not save a partial game if a user is missing', async () => {
      const { users, room } = await createFixture();

      // This user does not exist in our isolated test DB.
      const missingUserId = 2_147_483_647;

      await expect(
        service.startGame({
          roomId: room.id,
          participantIds: [
            users[0].id,
            users[1].id,
            missingUserId,
          ],
        })
      ).rejects.toThrow();

      // The nested create failed; no game should exist.
      const saved = await prisma.game.findUnique({
        where: { roomId: room.id },
      });

      expect(saved).toBeNull();
    });

    // ==========================================
    // TEST 3 — Real duplicate-vote protection
    // ==========================================

    it('stores only one vote from concurrent requests', async () => {
      const { users, room } = await createFixture();

      const started = await service.startGame({
        roomId: room.id,
        participantIds: users.map(user => user.id),
      });

      // Prepare the voting phase for this test.
      await prisma.game.update({
        where: { id: started.gameId },
        data: {
          phase: 'VOTING',
          phaseEndsAt: new Date(Date.now() + 60_000),
        },
      });

      const voterId = users[0].id;
      const targetId = users[1].id;

      // Send two votes without waiting between them.
      const results = await Promise.allSettled([
        service.submitVote(
          started.gameId, voterId, targetId
        ),
        service.submitVote(
          started.gameId, voterId, targetId
        ),
      ]);

      expect(
        results.filter(r => r.status === 'fulfilled')
      ).toHaveLength(1);

      const rejected = results.find(
        r => r.status === 'rejected'
      );

      expect(rejected?.status).toBe('rejected');

      if (rejected?.status === 'rejected') {
        expect(rejected.reason.message)
          .toBe('VOTE_ALREADY_SUBMITTED');
      }

      const round = await prisma.gameRound.findUnique({
        where: {
          gameId_number: {
            gameId: started.gameId,
            number: 1,
          },
        },
      });

      const voteCount = await prisma.vote.count({
        where: { roundId: round!.id },
      });

      expect(voteCount).toBe(1);
    });

    // ==========================================
    // TEST 4 — Real victory and transaction
    // ==========================================

    it('commits a Detective victory when the Spy is eliminated', async () => {
      const { users, room } = await createFixture();

      const started = await service.startGame({
        roomId: room.id,
        participantIds: users.map(user => user.id),
      });

      const players = await prisma.gamePlayer.findMany({
        where: { gameId: started.gameId },
      });

      const spy = players.find(p => p.role === 'SPY')!;
      const detectives = players.filter(
        p => p.role === 'DETECTIVE'
      );

      // Enter voting with time remaining.
      await prisma.game.update({
        where: { id: started.gameId },
        data: {
          phase: 'VOTING',
          phaseEndsAt: new Date(Date.now() + 60_000),
        },
      });

      // Both Detectives vote for the Spy.
      for (const detective of detectives) {
        await service.submitVote(
          started.gameId,
          detective.userId,
          spy.userId,
        );
      }

      // Simulate the server-side voting deadline.
      await prisma.game.update({
        where: { id: started.gameId },
        data: {
          phaseEndsAt: new Date(Date.now() - 1000),
        },
      });

      const listener = vi.fn();
      const unsubscribe = events.subscribe(listener);

      try {
        const result = await service.resolveRound(
          started.gameId,
        );

        expect(result.nextPhase).toBe('FINISHED');
        expect(result.finalResult?.winner)
          .toBe('DETECTIVES');

        const savedGame = await prisma.game.findUnique({
          where: { id: started.gameId },
        });

        expect(savedGame?.phase).toBe('FINISHED');
        expect(savedGame?.winner).toBe('DETECTIVES');
        expect(savedGame?.endedAt).not.toBeNull();

        const savedSpy = await prisma.gamePlayer.findUnique({
          where: { id: spy.id },
        });

        expect(savedSpy?.participationStatus)
          .toBe('ELIMINATED');

        const round = await prisma.gameRound.findUnique({
          where: {
            gameId_number: {
              gameId: started.gameId,
              number: 1,
            },
          },
        });

        expect(round?.outcome).toBe('ELIMINATED');
        expect(round?.eliminatedGamePlayerId)
          .toBe(spy.id);

        expect(
          listener.mock.calls.map(([event]) => event.name)
        ).toEqual([
          'game.player_updated',
          'game.round_resolved',
          'game.ended',
        ]);
      } finally {
        unsubscribe();
      }
    });

    // ==========================================
    // TEST 5 — Real transaction rollback
    // ==========================================

    it('rolls back resolution if creating the next round fails', async () => {
      const { users, room } = await createFixture(4);

      const started = await service.startGame({
        roomId: room.id,
        participantIds: users.map(user => user.id),
      });

      // Force a voting deadline that has expired.
      await prisma.game.update({
        where: { id: started.gameId },
        data: {
          phase: 'VOTING',
          phaseEndsAt: new Date(Date.now() - 1000),
        },
      });

      // Deliberately create Round 2 ahead of time.
      // The Game Engine will later try to create it again.
      await prisma.gameRound.create({
        data: {
          gameId: started.gameId,
          number: 2,
        },
      });

      const listener = vi.fn();
      const unsubscribe = events.subscribe(listener);

      try {
        // No votes means the game should create Round 2.
        // But Round 2 already exists, so PostgreSQL
        // rejects the duplicate with P2002.
        await expect(
          service.resolveRound(started.gameId)
        ).rejects.toMatchObject({
            message: 'NEXT_ROUND_CONFLICT',
            cause: {
                code: 'P2002',
            },
        });

        // Verify the earlier transaction changes
        // were rolled back.
        const savedGame = await prisma.game.findUnique({
          where: { id: started.gameId },
        });

        expect(savedGame?.phase).toBe('VOTING');
        expect(savedGame?.currentRoundNumber).toBe(1);
        expect(savedGame?.winner).toBeNull();

        const round1 = await prisma.gameRound.findUnique({
          where: {
            gameId_number: {
              gameId: started.gameId,
              number: 1,
            },
          },
        });

        expect(round1?.outcome).toBeNull();
        expect(round1?.resolvedAt).toBeNull();

        // No events from a failed transaction.
        expect(listener).not.toHaveBeenCalled();
      } finally {
        unsubscribe();
      }
    });


// ==========================================
// PART 14C — REAL CONCURRENCY TESTS
// ==========================================

it('rejects clues after the game enters discussion', async () => {
  const { users, room } = await createFixture();

  const started = await service.startGame({
    roomId: room.id,
    participantIds: users.map(user => user.id),
  });

  await prisma.game.update({
    where: { id: started.gameId },
    data: {
      phase: 'DISCUSSION',
      phaseEndsAt: new Date(Date.now() + 60_000),
    },
  });

  await expect(
    service.submitClue(
      started.gameId,
      users[0].id,
      'Beach',
    ),
  ).rejects.toThrow('INVALID_PHASE');

  const round = await prisma.gameRound.findUnique({
    where: {
      gameId_number: {
        gameId: started.gameId,
        number: 1,
      },
    },
  });

  const count = await prisma.clue.count({
    where: { roundId: round!.id },
  });

  expect(count).toBe(0);
});

it('keeps only one of two identical concurrent clues', async () => {
  const { users, room } = await createFixture();

  const started = await service.startGame({
    roomId: room.id,
    participantIds: users.map(user => user.id),
  });

  const results = await Promise.allSettled([
    service.submitClue(
      started.gameId,
      users[0].id,
      'Beach',
    ),
    service.submitClue(
      started.gameId,
      users[1].id,
      'beach',
    ),
  ]);

  expect(
    results.filter(result => result.status === 'fulfilled')
  ).toHaveLength(1);

  const rejected = results.find(
    result => result.status === 'rejected'
  );

  expect(rejected?.status).toBe('rejected');

  if (rejected?.status === 'rejected') {
    expect(rejected.reason.message).toBe('DUPLICATE_CLUE');
  }

  const round = await prisma.gameRound.findUnique({
    where: {
      gameId_number: {
        gameId: started.gameId,
        number: 1,
      },
    },
  });

  const count = await prisma.clue.count({
    where: { roundId: round!.id },
  });

  expect(count).toBe(1);
});

it('rejects a vote when another transaction changes the phase', async () => {
  const { users, room } = await createFixture();

  const started = await service.startGame({
    roomId: room.id,
    participantIds: users.map(user => user.id),
  });

  await prisma.game.update({
    where: { id: started.gameId },
    data: {
      phase: 'VOTING',
      phaseEndsAt: new Date(Date.now() + 60_000),
    },
  });

  let signalLocked!: () => void;
  let releaseLock!: () => void;

  const locked = new Promise<void>(resolve => {
    signalLocked = resolve;
  });

  const released = new Promise<void>(resolve => {
    releaseLock = resolve;
  });

  // Transaction A locks the game and changes its phase.
  const blocker = prisma.$transaction(async tx => {
    await tx.$queryRaw`
      SELECT "id"
      FROM "games"
      WHERE "id" = ${started.gameId}::uuid
      FOR NO KEY UPDATE
    `;

    signalLocked();

    await released;

    await tx.game.update({
      where: { id: started.gameId },
      data: {
        phase: 'DISCUSSION',
        phaseEndsAt: new Date(Date.now() + 60_000),
      },
    });
  }, {
    isolationLevel: 'ReadCommitted',
    timeout: 10_000,
  });

  await locked;

  // Transaction B tries to submit a vote.
  const submission = service.submitVote(
    started.gameId,
    users[0].id,
    users[1].id,
  );

  // Give the concurrent voting transaction time to attempt
  // to acquire the game lock before the phase changes.
  await new Promise<void>(resolve => setTimeout(resolve, 100));

  // Let transaction A commit the phase change.
  releaseLock();
  await blocker;

  // The vote must not be accepted in DISCUSSION.
  await expect(submission).rejects.toThrow('INVALID_PHASE');

  const round = await prisma.gameRound.findUnique({
    where: {
      gameId_number: {
        gameId: started.gameId,
        number: 1,
      },
    },
  });

  const voteCount = await prisma.vote.count({
    where: { roundId: round!.id },
  });

  expect(voteCount).toBe(0);
});


it('persists a Detective victory when the Spy disconnects before resolution', async () => {
  const { users, room } = await createFixture();

  const started = await service.startGame({
    roomId: room.id,
    participantIds: users.map(user => user.id),
  });

  const players = await prisma.gamePlayer.findMany({
    where: { gameId: started.gameId },
  });

  const spy = players.find(p => p.role === 'SPY')!;
  const detectives = players.filter(p => p.role === 'DETECTIVE');

  // Enter voting with time remaining.
  await prisma.game.update({
    where: { id: started.gameId },
    data: {
      phase: 'VOTING',
      phaseEndsAt: new Date(Date.now() + 60_000),
    },
  });

  // Both Detectives vote for the Spy.
  for (const detective of detectives) {
    await service.submitVote(
      started.gameId,
      detective.userId,
      spy.userId,
    );
  }

  // The Spy loses their connection before resolution.
  await service.markDisconnected(started.gameId, spy.userId);

  // Expire the voting deadline.
  await prisma.game.update({
    where: { id: started.gameId },
    data: {
      phaseEndsAt: new Date(Date.now() - 1000),
    },
  });

  const result = await service.resolveRound(started.gameId);

  // Voting must take priority over disconnection.
  expect(result.outcome).toBe('ELIMINATED');
  expect(result.eliminatedUserId).toBe(spy.userId);
  expect(result.nextPhase).toBe('FINISHED');
  expect(result.finalResult?.winner).toBe('DETECTIVES');
  expect(result.departedUserIds).toEqual([]);

  // Verify what PostgreSQL actually saved.
  const savedSpy = await prisma.gamePlayer.findUnique({
    where: { id: spy.id },
  });

  expect(savedSpy?.participationStatus).toBe('ELIMINATED');

  const savedGame = await prisma.game.findUnique({
    where: { id: started.gameId },
  });

  expect(savedGame?.phase).toBe('FINISHED');
  expect(savedGame?.winner).toBe('DETECTIVES');
  expect(savedGame?.terminationReason).toBeNull();

  const savedRound = await prisma.gameRound.findUnique({
    where: {
      gameId_number: {
        gameId: started.gameId,
        number: 1,
      },
    },
  });

  expect(savedRound?.outcome).toBe('ELIMINATED');
  expect(savedRound?.eliminatedGamePlayerId).toBe(spy.id);
});


it('persists a tie before terminating for Spy disconnection', async () => {
  const { users, room } = await createFixture();

  const started = await service.startGame({
    roomId: room.id,
    participantIds: users.map(user => user.id),
  });

  const players = await prisma.gamePlayer.findMany({
    where: { gameId: started.gameId },
  });

  const spy = players.find(p => p.role === 'SPY')!;
  const detectives = players.filter(p => p.role === 'DETECTIVE');

  await prisma.game.update({
    where: { id: started.gameId },
    data: {
      phase: 'VOTING',
      phaseEndsAt: new Date(Date.now() + 60_000),
    },
  });

  // One vote for the Spy and one for a Detective.
  await service.submitVote(
    started.gameId,
    detectives[0].userId,
    spy.userId,
  );

  await service.submitVote(
    started.gameId,
    detectives[1].userId,
    detectives[0].userId,
  );

  // Spy disconnects before voting ends.
  await service.markDisconnected(started.gameId, spy.userId);

  await prisma.game.update({
    where: { id: started.gameId },
    data: {
      phaseEndsAt: new Date(Date.now() - 1000),
    },
  });

  const result = await service.resolveRound(started.gameId);

  // Tie means no voting winner.
  expect(result.outcome).toBe('TIE');
  expect(result.eliminatedUserId).toBeNull();

  // Now the Spy's disconnection causes termination.
  expect(result.nextPhase).toBe('TERMINATED');
  expect(result.finalResult?.winner).toBeNull();
  expect(result.finalResult?.reason).toBe('SPY_DEPARTED');
  expect(result.departedUserIds).toEqual([spy.userId]);

  const savedRound = await prisma.gameRound.findUnique({
    where: {
      gameId_number: {
        gameId: started.gameId,
        number: 1,
      },
    },
  });

  expect(savedRound?.outcome).toBe('TIE');
  expect(savedRound?.resolvedAt).not.toBeNull();

  const savedSpy = await prisma.gamePlayer.findUnique({
    where: { id: spy.id },
  });

  expect(savedSpy?.participationStatus).toBe('DEPARTED');

  const savedGame = await prisma.game.findUnique({
    where: { id: started.gameId },
  });

  expect(savedGame?.phase).toBe('TERMINATED');
  expect(savedGame?.terminationReason).toBe('SPY_DEPARTED');
});


it('keeps roles private during play and reveals the Spy after victory', async () => {
  const { users, room } = await createFixture();

  const started = await service.startGame({
    roomId: room.id,
    participantIds: users.map(user => user.id),
  });

  const players = await prisma.gamePlayer.findMany({
    where: { gameId: started.gameId },
  });

  const spy = players.find(p => p.role === 'SPY')!;
  const detectives = players.filter(p => p.role === 'DETECTIVE');

  // 1. Retrieve private states while the game is active.
  const spyBefore = await service.getPlayerState(
    started.gameId,
    spy.userId,
  );

  const detectiveBefore = await service.getPlayerState(
    started.gameId,
    detectives[0].userId,
  );

  // The Spy cannot see the secret word.
  expect(spyBefore).not.toHaveProperty('secretWord');
  expect(spyBefore.finalResult).toBeNull();

  // The Detective knows the word, but not the Spy's identity.
  expect(detectiveBefore.secretWord).toEqual(expect.any(String));
  expect(detectiveBefore.finalResult).toBeNull();

  for (const player of detectiveBefore.players) {
    expect(player).not.toHaveProperty('role');
  }

  // 2. Enter voting with time remaining.
  await prisma.game.update({
    where: { id: started.gameId },
    data: {
      phase: 'VOTING',
      phaseEndsAt: new Date(Date.now() + 60_000),
    },
  });

  // Both Detectives vote for the Spy.
  for (const detective of detectives) {
    await service.submitVote(
      started.gameId,
      detective.userId,
      spy.userId,
    );
  }

  // 3. Expire the voting deadline.
  await prisma.game.update({
    where: { id: started.gameId },
    data: {
      phaseEndsAt: new Date(Date.now() - 1000),
    },
  });

  const resolution = await service.resolveRound(started.gameId);

  expect(resolution.nextPhase).toBe('FINISHED');
  expect(resolution.finalResult?.winner).toBe('DETECTIVES');

  // 4. Both roles must receive the final revelation.
  for (const userId of [spy.userId, detectives[0].userId]) {
    const state = await service.getPlayerState(
      started.gameId,
      userId,
    );

    expect(state.phase).toBe('FINISHED');

    expect(state.finalResult).toEqual({
      gameId: started.gameId,
      status: 'FINISHED',
      winner: 'DETECTIVES',
      reason: null,
      endedAt: expect.any(String),
      revelation: {
        spyUserId: spy.userId,
        secretWord: detectiveBefore.secretWord,
      },
    });

    // The public player list still contains no secret roles.
    for (const player of state.players) {
      expect(player).not.toHaveProperty('role');
    }
  }
});

it('starts discussion early after all active players submit clues', async () => {
    const { users, room } = await createFixture();

    const started = await service.startGame({
        roomId: room.id,
        participantIds: users.map(user => user.id),
    });

    const initialGame = await prisma.game.findUniqueOrThrow({
        where: { id: started.gameId },
    });

    const nowMs = Date.now();

    const listener = vi.fn();
    const unsubscribe = events.subscribe(listener);

    try {
        await service.submitClue(
            started.gameId, users[0].id, 'Beach', nowMs,
        );

        await service.submitClue(
            started.gameId, users[1].id, 'Sand', nowMs,
        );

        // Discussion must not start before the last clue.
        const waitingGame = await prisma.game.findUniqueOrThrow({
            where: { id: started.gameId },
        });

        expect(waitingGame.phase).toBe('CLUE_SUBMISSION');
        expect(waitingGame.phaseEndsAt).toEqual(
            initialGame.phaseEndsAt,
        );

        await service.submitClue(
            started.gameId, users[2].id, 'Ocean', nowMs,
        );

        const updatedGame = await prisma.game.findUniqueOrThrow({
            where: { id: started.gameId },
        });

        expect(updatedGame.phase).toBe('DISCUSSION');
        expect(updatedGame.currentRoundNumber).toBe(1);
        expect(updatedGame.phaseEndsAt).toEqual(
            new Date(nowMs + 90_000),
        );

        const round = await prisma.gameRound.findUniqueOrThrow({
            where: {
                gameId_number: {
                    gameId: started.gameId,
                    number: 1,
                },
            },
        });

        const clueCount = await prisma.clue.count({
            where: { roundId: round.id },
        });

        expect(clueCount).toBe(3);

        expect(listener).toHaveBeenCalledTimes(4);

        expect(listener).toHaveBeenLastCalledWith({
            name: 'game.phase_changed',
            roomId: room.id,
            payload: {
                gameId: started.gameId,
                phase: 'DISCUSSION',
                roundNumber: 1,
                phaseEndsAt: new Date(nowMs + 90_000).toISOString(),
            },
        });
    } finally {
        unsubscribe();
    }
});

it('starts discussion only once when all players submit clues concurrently', async () => {
    const { users, room } = await createFixture();

    const started = await service.startGame({
        roomId: room.id,
        participantIds: users.map(user => user.id),
    });

    const nowMs = Date.now();

    const listener = vi.fn();
    const unsubscribe = events.subscribe(listener);

    try {
        const results = await Promise.allSettled([
            service.submitClue(
                started.gameId, users[0].id, 'Beach', nowMs,
            ),
            service.submitClue(
                started.gameId, users[1].id, 'Sand', nowMs,
            ),
            service.submitClue(
                started.gameId, users[2].id, 'Ocean', nowMs,
            ),
        ]);

        // All three concurrent submissions must succeed.
        expect(results.map(result => result.status)).toEqual([
            'fulfilled',
            'fulfilled',
            'fulfilled',
        ]);

        const game = await prisma.game.findUniqueOrThrow({
            where: { id: started.gameId },
        });

        expect(game.phase).toBe('DISCUSSION');
        expect(game.currentRoundNumber).toBe(1);
        expect(game.phaseEndsAt).toEqual(
            new Date(nowMs + 90_000),
        );

        const round = await prisma.gameRound.findUniqueOrThrow({
            where: {
                gameId_number: {
                    gameId: started.gameId,
                    number: 1,
                },
            },
        });

        const clueCount = await prisma.clue.count({
            where: { roundId: round.id },
        });

        expect(clueCount).toBe(3);

        const clueEvents = listener.mock.calls.filter(
            ([event]) => event.name === 'game.clue_submitted',
        );

        const phaseEvents = listener.mock.calls.filter(
            ([event]) => event.name === 'game.phase_changed',
        );

        expect(clueEvents).toHaveLength(3);
        expect(phaseEvents).toHaveLength(1);
        expect(listener).toHaveBeenCalledTimes(4);
    } finally {
        unsubscribe();
    }
});

it('finishes the game early when the final vote eliminates the Spy', async () => {
    const { users, room } = await createFixture();

    const started = await service.startGame({
        roomId: room.id,
        participantIds: users.map(user => user.id),
    });

    const spy = await prisma.gamePlayer.findFirstOrThrow({
        where: {
            gameId: started.gameId,
            role: 'SPY',
        },
    });

    const nowMs = Date.now();
    const deadline = new Date(nowMs + 30_000);

    await prisma.game.update({
        where: { id: started.gameId },
        data: {
            phase: 'VOTING',
            phaseEndsAt: deadline,
        },
    });

    const listener = vi.fn();
    const unsubscribe = events.subscribe(listener);

    try {
        // First two players vote for the Spy.
        await service.submitVote(
            started.gameId, users[0].id, spy.userId, nowMs,
        );

        await service.submitVote(
            started.gameId, users[1].id, spy.userId, nowMs,
        );

        const waitingGame = await prisma.game.findUniqueOrThrow({
            where: { id: started.gameId },
        });

        expect(waitingGame.phase).toBe('VOTING');
        expect(waitingGame.phaseEndsAt).toEqual(deadline);
        expect(listener).not.toHaveBeenCalled();

        // The final vote must immediately resolve the round.
        await service.submitVote(
            started.gameId, users[2].id, spy.userId, nowMs,
        );

        const finishedGame = await prisma.game.findUniqueOrThrow({
            where: { id: started.gameId },
        });

        expect(finishedGame.phase).toBe('FINISHED');
        expect(finishedGame.winner).toBe('DETECTIVES');
        expect(finishedGame.phaseEndsAt).toBeNull();
        expect(finishedGame.endedAt).toEqual(new Date(nowMs));

        const eliminatedSpy = await prisma.gamePlayer.findUniqueOrThrow({
            where: { id: spy.id },
        });

        expect(eliminatedSpy.participationStatus).toBe('ELIMINATED');

        const round = await prisma.gameRound.findUniqueOrThrow({
            where: {
                gameId_number: {
                    gameId: started.gameId,
                    number: 1,
                },
            },
        });

        expect(await prisma.vote.count({
            where: { roundId: round.id },
        })).toBe(3);

        expect(listener).toHaveBeenLastCalledWith({
            name: 'game.ended',
            roomId: room.id,
            payload: {
                gameId: started.gameId,
                roomId: room.id,
                status: 'FINISHED',
                winner: 'DETECTIVES',
                reason: null,
                endedAt: new Date(nowMs).toISOString(),
            },
        });
    } finally {
        unsubscribe();
    }
});

it('starts exactly one next round when concurrent votes result in a tie', async () => {
    const { users, room } = await createFixture();

    const started = await service.startGame({
        roomId: room.id,
        participantIds: users.map(user => user.id),
    });

    const nowMs = Date.now();

    await prisma.game.update({
        where: { id: started.gameId },
        data: {
            phase: 'VOTING',
            phaseEndsAt: new Date(nowMs + 30_000),
        },
    });

    const listener = vi.fn();
    const unsubscribe = events.subscribe(listener);

    try {
        const results = await Promise.allSettled([
            service.submitVote(
                started.gameId, users[0].id, users[1].id, nowMs,
            ),
            service.submitVote(
                started.gameId, users[1].id, users[2].id, nowMs,
            ),
            service.submitVote(
                started.gameId, users[2].id, users[0].id, nowMs,
            ),
        ]);

        expect(results.map(result => result.status)).toEqual([
            'fulfilled',
            'fulfilled',
            'fulfilled',
        ]);

        const game = await prisma.game.findUniqueOrThrow({
            where: { id: started.gameId },
        });

        expect(game.phase).toBe('CLUE_SUBMISSION');
        expect(game.currentRoundNumber).toBe(2);
        expect(game.phaseEndsAt).toEqual(
            new Date(nowMs + 60_000),
        );
        expect(game.winner).toBeNull();

        const rounds = await prisma.gameRound.findMany({
            where: { gameId: started.gameId },
            orderBy: { number: 'asc' },
        });

        expect(rounds).toHaveLength(2);
        expect(rounds[0].number).toBe(1);
        expect(rounds[0].outcome).toBe('TIE');
        expect(rounds[0].resolvedAt).not.toBeNull();
        expect(rounds[1].number).toBe(2);
        expect(rounds[1].resolvedAt).toBeNull();

        expect(await prisma.vote.count({
            where: { roundId: rounds[0].id },
        })).toBe(3);

        expect(await prisma.gamePlayer.count({
            where: {
                gameId: started.gameId,
                participationStatus: 'ACTIVE',
            },
        })).toBe(3);

        const resolutionEvents = listener.mock.calls.filter(
            ([event]) => event.name === 'game.round_resolved',
        );

        const phaseEvents = listener.mock.calls.filter(
            ([event]) => event.name === 'game.phase_changed',
        );

        expect(resolutionEvents).toHaveLength(1);
        expect(phaseEvents).toHaveLength(1);
        expect(listener).toHaveBeenCalledTimes(2);
    } finally {
        unsubscribe();
    }
});

it('keeps voting open when an active player is disconnected despite all votes being submitted', async () => {
    const { users, room } = await createFixture();

    const started = await service.startGame({
        roomId: room.id,
        participantIds: users.map(user => user.id),
    });

    const nowMs = Date.now();
    const deadline = new Date(nowMs + 30_000);

    await prisma.game.update({
        where: { id: started.gameId },
        data: {
            phase: 'VOTING',
            phaseEndsAt: deadline,
        },
    });

    // The first player votes and then disconnects.
    await service.submitVote(
        started.gameId, users[0].id, users[1].id, nowMs,
    );

    await service.markDisconnected(
        started.gameId, users[0].id,
    );

    const listener = vi.fn();
    const unsubscribe = events.subscribe(listener);

    try {
        await service.submitVote(
            started.gameId, users[1].id, users[2].id, nowMs,
        );

        await service.submitVote(
            started.gameId, users[2].id, users[0].id, nowMs,
        );

        const game = await prisma.game.findUniqueOrThrow({
            where: { id: started.gameId },
        });

        expect(game.phase).toBe('VOTING');
        expect(game.currentRoundNumber).toBe(1);
        expect(game.phaseEndsAt).toEqual(deadline);

        const round = await prisma.gameRound.findUniqueOrThrow({
            where: {
                gameId_number: {
                    gameId: started.gameId,
                    number: 1,
                },
            },
        });

        expect(await prisma.vote.count({
            where: { roundId: round.id },
        })).toBe(3);

        expect(round.outcome).toBeNull();
        expect(round.resolvedAt).toBeNull();

        const disconnectedPlayer =
            await prisma.gamePlayer.findUniqueOrThrow({
                where: {
                    gameId_userId: {
                        gameId: started.gameId,
                        userId: users[0].id,
                    },
                },
            });

        expect(disconnectedPlayer.participationStatus).toBe('ACTIVE');
        expect(disconnectedPlayer.connectionStatus).toBe('DISCONNECTED');

        expect(listener).not.toHaveBeenCalled();
    } finally {
        unsubscribe();
    }
});

it('rolls back the final vote when early round resolution fails', async () => {
    const { users, room } = await createFixture();

    const started = await service.startGame({
        roomId: room.id,
        participantIds: users.map(user => user.id),
    });

    const nowMs = Date.now();
    const deadline = new Date(nowMs + 30_000);

    await prisma.game.update({
        where: { id: started.gameId },
        data: {
            phase: 'VOTING',
            phaseEndsAt: deadline,
        },
    });

    // Deliberately create Round 2 to cause a conflict
    // when early round resolution attempts to create it.
    await prisma.gameRound.create({
        data: {
            gameId: started.gameId,
            number: 2,
        },
    });

    await service.submitVote(
        started.gameId, users[0].id, users[1].id, nowMs,
    );

    await service.submitVote(
        started.gameId, users[1].id, users[2].id, nowMs,
    );

    const listener = vi.fn();
    const unsubscribe = events.subscribe(listener);

    try {
        // The final vote produces a tie.
        // Creating Round 2 must fail with P2002.
        await expect(
            service.submitVote(
                started.gameId, users[2].id, users[0].id, nowMs,
            ),
        ).rejects.toMatchObject({
            message: 'NEXT_ROUND_CONFLICT',
            cause: {
                code: 'P2002',
            },
        });

        const game = await prisma.game.findUniqueOrThrow({
            where: { id: started.gameId },
        });

        expect(game.phase).toBe('VOTING');
        expect(game.currentRoundNumber).toBe(1);
        expect(game.phaseEndsAt).toEqual(deadline);
        expect(game.winner).toBeNull();
        expect(game.endedAt).toBeNull();

        const round = await prisma.gameRound.findUniqueOrThrow({
            where: {
                gameId_number: {
                    gameId: started.gameId,
                    number: 1,
                },
            },
        });

        expect(round.outcome).toBeNull();
        expect(round.resolvedAt).toBeNull();

        const votes = await prisma.vote.findMany({
            where: { roundId: round.id },
        });

        // Only the first two successful votes remain.
        expect(votes).toHaveLength(2);

        const finalVoter = await prisma.gamePlayer.findUniqueOrThrow({
            where: {
                gameId_userId: {
                    gameId: started.gameId,
                    userId: users[2].id,
                },
            },
        });

        expect(
            votes.some(vote =>
                vote.voterGamePlayerId === finalVoter.id
            ),
        ).toBe(false);

        expect(listener).not.toHaveBeenCalled();
    } finally {
        unsubscribe();
    }
});

  },
);
