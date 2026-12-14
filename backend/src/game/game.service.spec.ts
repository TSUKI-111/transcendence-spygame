
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GameService } from './game.service.js';
import { GameEventsService } from './game-events.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('GameService', () => {
  let service: GameService;
  // Fake Prisma database for unit tests
  const prismaMock = {
    game: {
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    gamePlayer: {
      findUnique: vi.fn(),
    },
    gameRound: {
      findUnique: vi.fn(),
    },
    clue: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
    vote: {
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  };
  const txMock = {
    game: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    gameRound: {
      findUnique: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    gamePlayer: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    $queryRaw: vi.fn(),
    clue: {
      create: vi.fn(),
    },
    vote: {
      findMany: vi.fn(),
      create: vi.fn(),
    },
  };
  const eventsMock = {
    publish: vi.fn(),
  };
  const dbDeadline = new Date('2030-01-01T12:00:00.000Z');
  // Prepare a valid game, player and round for clue tests
  function mockClueDatabase(roomId = randomUUID()) {
    prismaMock.game.findUnique.mockResolvedValueOnce({
      roomId,
      phase: 'CLUE_SUBMISSION',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
    });
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ACTIVE',
      connectionStatus: 'CONNECTED',
    });
    prismaMock.gameRound.findUnique.mockResolvedValueOnce({
      id: 88,
    });
    prismaMock.clue.create.mockResolvedValueOnce({});
  }
  function mockVotingDatabase(targetPlayerId = 88) {
    // Game is currently in the voting phase
    prismaMock.game.findUnique.mockResolvedValueOnce({
      phase: 'VOTING',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
    });
    // Voter
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ACTIVE',
      connectionStatus: 'CONNECTED',
    });
    // Target
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: targetPlayerId,
      participationStatus: 'ACTIVE',
    });
    // Current round
    prismaMock.gameRound.findUnique.mockResolvedValueOnce({
      id: 99,
    });
    // Successful database insertion
    prismaMock.vote.create.mockResolvedValueOnce({});
  }
  const players3 = [
    {
      id: 11,
      userId: 1,
      role: 'SPY',
      participationStatus: 'ACTIVE',
      connectionStatus: 'CONNECTED',
    },
    {
      id: 12,
      userId: 2,
      role: 'DETECTIVE',
      participationStatus: 'ACTIVE',
      connectionStatus: 'CONNECTED',
    },
    {
      id: 13,
      userId: 3,
      role: 'DETECTIVE',
      participationStatus: 'ACTIVE',
      connectionStatus: 'CONNECTED',
    },
  ];
  function mockRoundResolution(
    voteTargets: number[],
    players = players3,
  ) {
    const gameId = randomUUID();
    const roomId = randomUUID();
    txMock.game.findUnique.mockResolvedValueOnce({
      roomId,
      phase: 'VOTING',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
      players,
    });
    txMock.gameRound.findUnique.mockResolvedValueOnce({
      id: 101,
    });
    txMock.vote.findMany.mockResolvedValueOnce(
      voteTargets.map(targetGamePlayerId => ({
        targetGamePlayerId,
      }))
    );
    txMock.game.updateMany.mockResolvedValueOnce({
      count: 1,
    });
    txMock.gamePlayer.updateMany.mockResolvedValueOnce({
      count: 0,
    });
    txMock.gamePlayer.update.mockResolvedValueOnce({});
    txMock.gameRound.update.mockResolvedValueOnce({});
    txMock.gameRound.create.mockResolvedValueOnce({});
    return { gameId, roomId };
  }
  function mockConnectionDatabase(
    currentStatus: 'CONNECTED' | 'DISCONNECTED',
    phase: 'DISCUSSION' | 'VOTING' = 'DISCUSSION',
  ) {
    const roomId = randomUUID();
    txMock.game.findUnique.mockResolvedValueOnce({
      roomId,
      phase,
      phaseEndsAt: dbDeadline,
    });
    txMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ACTIVE',
      connectionStatus: currentStatus,
    });
    txMock.gamePlayer.updateMany.mockResolvedValueOnce({
      count: 1,
    });
    return roomId;
  }
  beforeEach(async () => {
    // 1. Reset regular Prisma mocks.
    prismaMock.game.findUnique.mockReset();
    prismaMock.game.create.mockReset();
    prismaMock.game.updateMany.mockReset();
    prismaMock.gamePlayer.findUnique.mockReset();
    prismaMock.gameRound.findUnique.mockReset();
    prismaMock.clue.create.mockReset();
    prismaMock.clue.findUnique.mockReset();
    prismaMock.clue.findFirst.mockReset();
    prismaMock.vote.create.mockReset();
    prismaMock.$transaction.mockReset();

    // 2. Reset transaction-client mocks.
    txMock.game.findUnique.mockReset();
    txMock.game.updateMany.mockReset();
    txMock.gameRound.findUnique.mockReset();
    txMock.gameRound.update.mockReset();
    txMock.gameRound.create.mockReset();
    txMock.gamePlayer.findUnique.mockReset();
    txMock.gamePlayer.updateMany.mockReset();
    txMock.gamePlayer.update.mockReset();
    txMock.gamePlayer.count.mockReset();
    txMock.clue.create.mockReset();
    txMock.vote.findMany.mockReset();
    txMock.vote.create.mockReset();
    txMock.$queryRaw.mockReset();

    eventsMock.publish.mockReset();

    // 3. Configure default responses AFTER resets.
    txMock.gamePlayer.count.mockResolvedValue(1);
    prismaMock.game.findUnique.mockResolvedValue(null);
    prismaMock.game.create.mockResolvedValue({});
    eventsMock.publish.mockResolvedValue(undefined);
    txMock.$queryRaw.mockResolvedValue([]); // PostgreSQL game row lock

    // Older duplicate-clue tests mock findUnique; production may use
    // findFirst to check the author after a P2002 constraint error.
    prismaMock.clue.findFirst.mockImplementation(
      (...args) => prismaMock.clue.findUnique(...args),
    );

    // 4. Forward queries/writes inside the transaction to the existing
    // Prisma mocks. Individual txMock.mockResolvedValueOnce(...) values
    // for round-resolution and connection tests still override these.
    txMock.game.findUnique.mockImplementation(
      (...args) => prismaMock.game.findUnique(...args),
    );
    txMock.gamePlayer.findUnique.mockImplementation(
      (...args) => prismaMock.gamePlayer.findUnique(...args),
    );
    txMock.gameRound.findUnique.mockImplementation(
      (...args) => prismaMock.gameRound.findUnique(...args),
    );
    txMock.clue.create.mockImplementation(
      (...args) => prismaMock.clue.create(...args),
    );
    txMock.vote.create.mockImplementation(
      (...args) => prismaMock.vote.create(...args),
    );

    // 5. Execute callback-style Prisma transactions using txMock.
    prismaMock.$transaction.mockImplementation(
      async (operation: (tx: typeof txMock) => Promise<unknown>) =>
        operation(txMock),
    );

    // 6. Instantiate the actual service with the mocks.
    const moduleRef = await Test.createTestingModule({
      providers: [
        GameService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: GameEventsService, useValue: eventsMock },
      ],
    }).compile();

    service = moduleRef.get<GameService>(GameService);
  });


  // ==========================================
  // 1. GAME INITIALIZATION

  // ==========================================

  it('starts a game with 3 players', async () => {
    const roomId = randomUUID();
    const result = await service.startGame({
      roomId,
      participantIds: [1, 2, 3],
    });
    expect(result.gameId).toEqual(expect.any(String));
    expect(result.roomId).toBe(roomId);
    expect(result.phase).toBe('CLUE_SUBMISSION');
    expect(result.roundNumber).toBe(1);
    expect(
      Number.isFinite(Date.parse(result.phaseEndsAt))
    ).toBe(true);
    // Public response must not expose private information
    expect(result).not.toHaveProperty('secretWord');
    expect(result).not.toHaveProperty('players');
  });

  it('rejects fewer than 3 players', async () => {
    await expect(
      service.startGame({
        roomId: randomUUID(),
        participantIds: [1, 2],
      })
    ).rejects.toThrow('INVALID_PLAYER_COUNT');
    expect(prismaMock.game.create).not.toHaveBeenCalled();
  });

  it('rejects duplicate player IDs', async () => {
    await expect(
      service.startGame({
        roomId: randomUUID(),
        participantIds: [1, 2, 2],
      })
    ).rejects.toThrow('DUPLICATE_PLAYERS');
    expect(prismaMock.game.create).not.toHaveBeenCalled();
  });

  it('prevents starting twice in the same room', async () => {
    const roomId = randomUUID();
    const firstGame = await service.startGame({
      roomId,
      participantIds: [1, 2, 3],
    });
    // Simulate an existing game in PostgreSQL
    prismaMock.game.findUnique.mockResolvedValueOnce({
      id: firstGame.gameId,
    });
    await expect(
      service.startGame({
        roomId,
        participantIds: [1, 2, 3],
      })
    ).rejects.toThrow('GAME_ALREADY_ACTIVE');
    expect(prismaMock.game.create).toHaveBeenCalledTimes(1);
  });

  it('assigns exactly one Spy and hides the secret word', async () => {
    const result = await service.startGame({
      roomId: randomUUID(),
      participantIds: [1, 2, 3],
    });
    expect(prismaMock.game.create).toHaveBeenCalledTimes(1);
    // Inspect the players passed to Prisma
    const createArgs = (
      prismaMock.game.create.mock.calls[0] as unknown[]
    )[0] as {
      data: {
        players: {
          create: Array<{ role: string }>;
        };
      };
    };
    const roles = createArgs.data.players.create.map(
      player => player.role
    );
    expect(roles).toHaveLength(3);
    expect(
      roles.filter(role => role === 'SPY')
    ).toHaveLength(1);
    expect(
      roles.filter(role => role === 'DETECTIVE')
    ).toHaveLength(2);
    expect(result).not.toHaveProperty('secretWord');
    expect(result).not.toHaveProperty('players');
  });

  it('creates the game, players and first round in Prisma', async () => {
    const roomId = randomUUID();
    const result = await service.startGame({
      roomId,
      participantIds: [1, 2, 3],
    });
    expect(prismaMock.game.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.game.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: result.gameId,
        phase: 'CLUE_SUBMISSION',
        currentRoundNumber: 1,
        secretWord: expect.any(String),
        phaseEndsAt: expect.any(Date),
        startedAt: expect.any(Date),
        room: {
          connect: { id: roomId },
        },
        rounds: {
          create: { number: 1 },
        },
        players: {
          create: expect.arrayContaining([
            expect.objectContaining({
              participationStatus: 'ACTIVE',
              connectionStatus: 'CONNECTED',
            }),
          ]),
        },
      }),
    });
  });

  // ==========================================
  // 2. PRIVATE PLAYER STATE

  // ==========================================

  it('returns Detective state with the secret word', async () => {
    const gameId = randomUUID();
    prismaMock.game.findUnique.mockResolvedValueOnce({
      id: gameId,
      players: [],
      phase: 'CLUE_SUBMISSION',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
      secretWord: 'ocean',
    });
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      role: 'DETECTIVE',
    });
    prismaMock.gameRound.findUnique.mockResolvedValueOnce({
      clues: [
        {
          text: 'water',
          author: { userId: 1 },
        },
      ],
      votes: [],
    });
    const state = await service.getPlayerState(gameId, 1);
    expect(state.gameId).toBe(gameId);
    expect(state.role).toBe('DETECTIVE');
    expect(state.secretWord).toBe('ocean');
    expect(state.phase).toBe('CLUE_SUBMISSION');
    expect(state.clues).toHaveLength(1);
    expect(state.clues[0].clue).toBe('water');
    expect(state.hasSubmittedClue).toBe(true);
    expect(state.phaseEndsAt).toBe(
      dbDeadline.toISOString()
    );
  });

  it('returns public player statuses without revealing other roles', async () => {
    const gameId = randomUUID();

    prismaMock.game.findUnique.mockResolvedValueOnce({
      id: gameId,
      phase: 'CLUE_SUBMISSION',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
      secretWord: 'ocean',
      players: [
      {
          userId: 1,
          participationStatus: 'ACTIVE',
          connectionStatus: 'CONNECTED',
          user: {
              displayName: 'Player One',
              avatarId: 1,
              avatarUrl: null,
          },
      },
      {
          userId: 2,
          participationStatus: 'ACTIVE',
          connectionStatus: 'DISCONNECTED',
          user: {
              displayName: 'Player Two',
              avatarId: 2,
              avatarUrl: null,
          },
      },
      {
          userId: 3,
          participationStatus: 'ELIMINATED',
          connectionStatus: 'CONNECTED',
          user: {
              displayName: 'Player Three',
              avatarId: null,
              avatarUrl: null,
          },
      },
    ],
    });

    // Player 1 is the Spy.
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      role: 'SPY',
    });

    prismaMock.gameRound.findUnique.mockResolvedValueOnce({
      clues: [],
      votes: [],
    });

    const state = await service.getPlayerState(gameId, 1);

    // Every participant's public status is available.
    expect(state.players).toEqual([
    {
        userId: 1,
        displayName: 'Player One',
        avatarId: 1,
        avatarUrl: null,
        participationStatus: 'ACTIVE',
        connectionStatus: 'CONNECTED',
    },
    {
        userId: 2,
        displayName: 'Player Two',
        avatarId: 2,
        avatarUrl: null,
        participationStatus: 'ACTIVE',
        connectionStatus: 'DISCONNECTED',
    },
    {
        userId: 3,
        displayName: 'Player Three',
        avatarId: null,
        avatarUrl: null,
        participationStatus: 'ELIMINATED',
        connectionStatus: 'CONNECTED',
    }]);

    // Other players' secret roles must not be exposed.
    for (const player of state.players) {
      expect(player).not.toHaveProperty('role');
    }

    // The Spy must still not receive the secret word.
    expect(state.role).toBe('SPY');
    expect(state).not.toHaveProperty('secretWord');
  });


  it('returns whether the current player already voted', async () => {
    const gameId = randomUUID();

    prismaMock.game.findUnique.mockResolvedValueOnce({
      id: gameId,
      phase: 'VOTING',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
      secretWord: 'ocean',
      players: [],
    });

    // The requesting player's internal GamePlayer ID is 77.
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      role: 'DETECTIVE',
    });

    // The player has one vote saved in the current round.
    prismaMock.gameRound.findUnique.mockResolvedValueOnce({
      clues: [],
      votes: [{ id: 101 }],
    });

    const state = await service.getPlayerState(gameId, 1);

    expect(state.hasSubmittedVote).toBe(true);

    // The response must not expose the player's vote choice.
    expect(state).not.toHaveProperty('votes');
    expect(state).not.toHaveProperty('targetUserId');
  });

  it('reveals the Spy and secret word after a normal victory', async () => {
    const gameId = randomUUID();
    const endedAt = new Date('2030-01-01T12:05:00.000Z');

    prismaMock.game.findUnique.mockResolvedValueOnce({
      id: gameId,
      phase: 'FINISHED',
      currentRoundNumber: 1,
      phaseEndsAt: null,
      secretWord: 'ocean',
      winner: 'DETECTIVES',
      terminationReason: null,
      endedAt,
      players: [
      {
          userId: 1,
          role: 'SPY',
          participationStatus: 'ELIMINATED',
          connectionStatus: 'CONNECTED',
          user: {
              displayName: 'Player One',
              avatarId: 1,
              avatarUrl: null,
          },
      },
      {
          userId: 2,
          role: 'DETECTIVE',
          participationStatus: 'ACTIVE',
          connectionStatus: 'CONNECTED',
          user: {
              displayName: 'Player Two',
              avatarId: 2,
              avatarUrl: null,
          },
      },
      {
          userId: 3,
          role: 'DETECTIVE',
          participationStatus: 'ACTIVE',
          connectionStatus: 'CONNECTED',
          user: {
              displayName: 'Player Three',
              avatarId: null,
              avatarUrl: null,
          },
      },
    ],
    });

    // The requesting player is the Spy.
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      role: 'SPY',
    });

    prismaMock.gameRound.findUnique.mockResolvedValueOnce({
      clues: [],
      votes: [],
    });

    const state = await service.getPlayerState(gameId, 1);

    expect(state.finalResult).toEqual({
      gameId,
      status: 'FINISHED',
      winner: 'DETECTIVES',
      reason: null,
      endedAt: endedAt.toISOString(),
      revelation: {
        spyUserId: 1,
        secretWord: 'ocean',
      },
    });

    // No other players' roles are exposed through the public list.
    for (const player of state.players) {
      expect(player).not.toHaveProperty('role');
    }
  });

  it('does not reveal secrets when the game is terminated', async () => {
    const gameId = randomUUID();
    const endedAt = new Date('2030-01-01T12:05:00.000Z');
  
    prismaMock.game.findUnique.mockResolvedValueOnce({
      id: gameId,
      phase: 'TERMINATED',
      currentRoundNumber: 1,
      phaseEndsAt: null,
      secretWord: 'ocean',
      winner: null,
      terminationReason: 'SPY_DEPARTED',
      endedAt,
      players: [
      {
          userId: 1,
          role: 'SPY',
          participationStatus: 'DEPARTED',
          connectionStatus: 'DISCONNECTED',
          user: {
              displayName: 'Player One',
              avatarId: 1,
              avatarUrl: null,
          },
      },
      {
          userId: 2,
          role: 'DETECTIVE',
          participationStatus: 'ACTIVE',
          connectionStatus: 'CONNECTED',
          user: {
              displayName: 'Player Two',
              avatarId: 2,
              avatarUrl: null,
          },
      },
      {
          userId: 3,
          role: 'DETECTIVE',
          participationStatus: 'ACTIVE',
          connectionStatus: 'CONNECTED',
          user: {
              displayName: 'Player Three',
              avatarId: null,
              avatarUrl: null,
          },
      },
    ],
    });
  
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      role: 'SPY',
    });
  
    prismaMock.gameRound.findUnique.mockResolvedValueOnce({
      clues: [],
      votes: [],
    });
  
    const state = await service.getPlayerState(gameId, 1);
  
    expect(state.finalResult).toEqual({
      gameId,
      status: 'TERMINATED',
      winner: null,
      reason: 'SPY_DEPARTED',
      endedAt: endedAt.toISOString(),
      revelation: null,
    });
  
    expect(state).not.toHaveProperty('secretWord');
  
    for (const player of state.players) {
      expect(player).not.toHaveProperty('role');
    }
  });

  it('never exposes the secret word to the Spy', async () => {
    const gameId = randomUUID();
    prismaMock.game.findUnique.mockResolvedValueOnce({
      id: gameId,
      phase: 'CLUE_SUBMISSION',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
      secretWord: 'ocean',
      players: [],
    });
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      role: 'SPY',
    });
    prismaMock.gameRound.findUnique.mockResolvedValueOnce({
      clues: [],
      votes: [],
    });
    const state = await service.getPlayerState(gameId, 2);
    expect(state.role).toBe('SPY');
    expect(state).not.toHaveProperty('secretWord');
    expect(state.hasSubmittedClue).toBe(false);
    expect(state.clues).toHaveLength(0);
  });

  it('rejects nonparticipants before reading clues', async () => {
    const gameId = randomUUID();
    prismaMock.game.findUnique.mockResolvedValueOnce({
      id: gameId,
      phase: 'CLUE_SUBMISSION',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
      secretWord: 'ocean',
    });
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.getPlayerState(gameId, 99)
    ).rejects.toThrow('NOT_GAME_PARTICIPANT');
    expect(
      prismaMock.gameRound.findUnique
    ).not.toHaveBeenCalled();
  });

  it('rejects departed players from accessing private game state', async () => {
    const gameId = randomUUID();

    prismaMock.game.findUnique.mockResolvedValueOnce({
      id: gameId,
      phase: 'DISCUSSION',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
      secretWord: 'ocean',
    });

    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      role: 'DETECTIVE',
      participationStatus: 'DEPARTED',
    });

    await expect(
      service.getPlayerState(gameId, 1),
    ).rejects.toThrow('PLAYER_NOT_ACTIVE');

    expect(prismaMock.gameRound.findUnique).not.toHaveBeenCalled();
  });


  describe('canReceiveGameEvents', () => {

    describe('getGamePresenceParticipantIds', () => {
      it('returns eligible participant IDs for an active game', async () => {
        const gameId = randomUUID();
      
        prismaMock.game.findUnique.mockResolvedValueOnce({
          phase: 'DISCUSSION',
          players: [
            { userId: 1 },
            { userId: 2 },
            { userId: 3 },
          ],
        });
      
        const result =
          await service.getGamePresenceParticipantIds(gameId);
      
        expect(result).toEqual([1, 2, 3]);
      
        expect(prismaMock.game.findUnique).toHaveBeenCalledWith({
          where: {
            id: gameId,
          },
          select: {
            phase: true,
            players: {
              where: {
                participationStatus: {
                  in: ['ACTIVE', 'ELIMINATED'],
                },
              },
              select: {
                userId: true,
              },
            },
          },
        });
      });
    
      it.each(['FINISHED', 'TERMINATED'])(
        'returns an empty list for a %s game',
        async (phase) => {
          prismaMock.game.findUnique.mockResolvedValueOnce({
            phase,
            players: [{ userId: 1 }],
          });
        
          const result =
            await service.getGamePresenceParticipantIds(randomUUID());
        
          expect(result).toEqual([]);
        },
      );
    
      it('rejects an unknown game', async () => {
        prismaMock.game.findUnique.mockResolvedValueOnce(null);
      
        await expect(
          service.getGamePresenceParticipantIds(randomUUID()),
        ).rejects.toThrow('GAME_NOT_FOUND');
      });
    });

    it.each([
      { status: 'ACTIVE', expected: true },
      { status: 'ELIMINATED', expected: true },
      { status: 'DEPARTED', expected: false },
    ])('returns $expected for $status players', async ({ status, expected }) => {
      const gameId = randomUUID();
      const userId = 1;

      prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
        participationStatus: status,
      });

      const result = await service.canReceiveGameEvents(gameId, userId);

      expect(result).toBe(expected);

      expect(prismaMock.gamePlayer.findUnique).toHaveBeenCalledWith({
        where: {
          gameId_userId: {
            gameId,
            userId,
          },
        },
        select: {
          participationStatus: true,
        },
      });
    });

    it('returns false for nonparticipants', async () => {
      const gameId = randomUUID();

      prismaMock.gamePlayer.findUnique.mockResolvedValueOnce(null);

      const result = await service.canReceiveGameEvents(gameId, 99);

      expect(result).toBe(false);
    });

    it('rejects invalid input without querying the database', async () => {
      const result = await service.canReceiveGameEvents('', -1);

      expect(result).toBe(false);
      expect(prismaMock.gamePlayer.findUnique).not.toHaveBeenCalled();
    });
  });


  it('rejects an unknown game', async () => {
    await expect(
      service.getPlayerState(randomUUID(), 1)
    ).rejects.toThrow('GAME_NOT_FOUND');
  });

  // ==========================================
  // 3. CLUE SUBMISSION

  // ==========================================

  it('keeps clue submission open when active players still need to submit', async () => {
    const gameId = randomUUID();
    const roomId = randomUUID();

    mockClueDatabase(roomId);

    txMock.gamePlayer.count.mockResolvedValueOnce(1);

    await service.submitClue(
      gameId,
      1,
      'Water',
      dbDeadline.getTime() - 10_000,
    );

    expect(txMock.gamePlayer.count).toHaveBeenCalledWith({
      where: {
        gameId,
        participationStatus: 'ACTIVE',
        clues: {
          none: {
            roundId: 88,
          },
        },
      },
    });

    expect(txMock.game.updateMany).not.toHaveBeenCalled();

    expect(eventsMock.publish).toHaveBeenCalledTimes(1);

    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.clue_submitted',
      roomId,
      payload: {
        gameId,
        roundNumber: 1,
        userId: 1,
        clue: 'Water',
      },
    });
  });

  it('starts discussion when all active players have submitted clues', async () => {
    const gameId = randomUUID();
    const roomId = randomUUID();

    const nowMs = dbDeadline.getTime() - 20_000;
    const expectedDeadline = new Date(nowMs + 90_000);

    mockClueDatabase(roomId);

    txMock.gamePlayer.count.mockResolvedValueOnce(0);

    txMock.game.updateMany.mockResolvedValueOnce({
      count: 1,
    });

    await service.submitClue(
      gameId,
      1,
      'Water',
      nowMs,
    );

    expect(txMock.game.updateMany).toHaveBeenCalledTimes(1);

    expect(txMock.game.updateMany).toHaveBeenCalledWith({
      where: {
        id: gameId,
        phase: 'CLUE_SUBMISSION',
        currentRoundNumber: 1,
        phaseEndsAt: dbDeadline,
      },
      data: {
        phase: 'DISCUSSION',
        phaseEndsAt: expectedDeadline,
      },
    });

    expect(eventsMock.publish).toHaveBeenCalledTimes(2);

    expect(eventsMock.publish).toHaveBeenNthCalledWith(1, {
      name: 'game.clue_submitted',
      roomId,
      payload: {
        gameId,
        roundNumber: 1,
        userId: 1,
        clue: 'Water',
      },
    });

    expect(eventsMock.publish).toHaveBeenNthCalledWith(2, {
      name: 'game.phase_changed',
      roomId,
      payload: {
        gameId,
        phase: 'DISCUSSION',
        roundNumber: 1,
        phaseEndsAt: expectedDeadline.toISOString(),
      },
    });
  });

  it('does not publish events when early discussion transition fails', async () => {
    const gameId = randomUUID();

    mockClueDatabase();

    txMock.gamePlayer.count.mockResolvedValueOnce(0);

    txMock.game.updateMany.mockResolvedValueOnce({
      count: 0,
    });

    await expect(
      service.submitClue(
        gameId,
        1,
        'Water',
        dbDeadline.getTime() - 10_000,
      ),
    ).rejects.toThrow('GAME_STATE_CHANGED');

    expect(eventsMock.publish).not.toHaveBeenCalled();
  });

  it('does not check early completion when clue insertion fails', async () => {
    const gameId = randomUUID();

    mockClueDatabase();

    prismaMock.clue.create.mockReset();

    prismaMock.clue.create.mockRejectedValueOnce({
      code: 'P2002',
    });

    prismaMock.clue.findUnique.mockResolvedValueOnce({
      id: 100,
    });

    await expect(
      service.submitClue(
        gameId,
        1,
        'Water',
        dbDeadline.getTime() - 10_000,
      ),
    ).rejects.toThrow('CLUE_ALREADY_SUBMITTED');

    expect(txMock.gamePlayer.count).not.toHaveBeenCalled();
    expect(txMock.game.updateMany).not.toHaveBeenCalled();
    expect(eventsMock.publish).not.toHaveBeenCalled();
  });

  it('saves a valid clue and trims spaces', async () => {
    mockClueDatabase();
    const gameId = randomUUID();
    const time = dbDeadline.getTime() - 1000;
    const result = await service.submitClue(
      gameId,
      1,
      '  Water  ',
      time
    );
    expect(result.gameId).toBe(gameId);
    expect(result.userId).toBe(1);
    expect(result.roundNumber).toBe(1);
    expect(result.clue).toBe('Water');
    expect(prismaMock.clue.create).toHaveBeenCalledWith({
      data: {
        roundId: 88,
        authorGamePlayerId: 77,
        text: 'Water',
        normalizedText: 'water',
        submittedAt: new Date(time),
      },
    });
  });

  it('rejects a second clue from the same player', async () => {
    mockClueDatabase();
    prismaMock.clue.create.mockReset();
    prismaMock.clue.create.mockRejectedValueOnce({
      code: 'P2002',
    });
    prismaMock.clue.findUnique.mockResolvedValueOnce({
      id: 100,
    });
    await expect(
      service.submitClue(
        randomUUID(),
        1,
        'Beach',
        dbDeadline.getTime() - 1000
      )
    ).rejects.toThrow('CLUE_ALREADY_SUBMITTED');
  });

  it('rejects duplicate clues ignoring capitalization', async () => {
    mockClueDatabase();
    prismaMock.clue.create.mockReset();
    prismaMock.clue.create.mockRejectedValueOnce({
      code: 'P2002',
    });
    // No previous clue from this author:
    // the unique constraint was the normalized clue text.
    prismaMock.clue.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.submitClue(
        randomUUID(),
        2,
        'WATER',
        dbDeadline.getTime() - 1000
      )
    ).rejects.toThrow('DUPLICATE_CLUE');
  });

  it('rejects clues at or after the deadline', async () => {
    mockClueDatabase();
    await expect(
      service.submitClue(
        randomUUID(),
        1,
        'Water',
        dbDeadline.getTime()
      )
    ).rejects.toThrow('PHASE_EXPIRED');
    expect(prismaMock.clue.create).not.toHaveBeenCalled();
  });

  it('rejects empty and oversized clues', async () => {
    const gameId = randomUUID();
    const time = dbDeadline.getTime() - 1000;
    mockClueDatabase();
    await expect(
      service.submitClue(gameId, 1, '   ', time)
    ).rejects.toThrow('EMPTY_CLUE');
    mockClueDatabase();
    await expect(
      service.submitClue(
        gameId,
        1,
        'a'.repeat(101),
        time
      )
    ).rejects.toThrow('CLUE_TOO_LONG');
    expect(prismaMock.clue.create).not.toHaveBeenCalled();
  });

  it('rejects clues from nonparticipants', async () => {
    prismaMock.game.findUnique.mockResolvedValueOnce({
      phase: 'CLUE_SUBMISSION',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
    });
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.submitClue(
        randomUUID(),
        99,
        'Water',
        dbDeadline.getTime() - 1000
      )
    ).rejects.toThrow('NOT_GAME_PARTICIPANT');
    expect(prismaMock.clue.create).not.toHaveBeenCalled();
  });

  it('rejects clues outside clue submission', async () => {
    prismaMock.game.findUnique.mockResolvedValueOnce({
      phase: 'DISCUSSION',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
    });
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ACTIVE',
      connectionStatus: 'CONNECTED',
    });
    await expect(
      service.submitClue(
        randomUUID(),
        1,
        'Water',
        dbDeadline.getTime() - 1000
      )
    ).rejects.toThrow('INVALID_PHASE');
    expect(prismaMock.clue.create).not.toHaveBeenCalled();
  });

  // ==========================================
  // 4. GAME PHASE TRANSITIONS

  // ==========================================

  it('moves from clues to discussion', async () => {
    const gameId = randomUUID();
    prismaMock.game.findUnique.mockResolvedValueOnce({
      phase: 'CLUE_SUBMISSION',
      phaseEndsAt: dbDeadline,
    });
    prismaMock.game.updateMany.mockResolvedValueOnce({
      count: 1,
    });
    const changed = await service.advancePhaseIfExpired(
      gameId,
      dbDeadline.getTime()
    );
    expect(changed).toBe(true);
    expect(prismaMock.game.updateMany).toHaveBeenCalledWith({
      where: {
        id: gameId,
        phase: 'CLUE_SUBMISSION',
        phaseEndsAt: dbDeadline,
      },
      data: {
        phase: 'DISCUSSION',
        phaseEndsAt: new Date(
          dbDeadline.getTime() + 90_000
        ),
      },
    });
  });

  it('moves from discussion to voting', async () => {
    const gameId = randomUUID();
    prismaMock.game.findUnique.mockResolvedValueOnce({
      phase: 'DISCUSSION',
      phaseEndsAt: dbDeadline,
    });
    prismaMock.game.updateMany.mockResolvedValueOnce({
      count: 1,
    });
    const changed = await service.advancePhaseIfExpired(
      gameId,
      dbDeadline.getTime()
    );
    expect(changed).toBe(true);
    expect(prismaMock.game.updateMany).toHaveBeenCalledWith({
      where: {
        id: gameId,
        phase: 'DISCUSSION',
        phaseEndsAt: dbDeadline,
      },
      data: {
        phase: 'VOTING',
        phaseEndsAt: new Date(
          dbDeadline.getTime() + 30_000
        ),
      },
    });
  });

  it('does not advance before the deadline', async () => {
    prismaMock.game.findUnique.mockResolvedValueOnce({
      phase: 'CLUE_SUBMISSION',
      phaseEndsAt: dbDeadline,
    });
    const changed = await service.advancePhaseIfExpired(
      randomUUID(),
      dbDeadline.getTime() - 1
    );
    expect(changed).toBe(false);
    expect(prismaMock.game.updateMany).not.toHaveBeenCalled();
  });

  it('resolves voting when its deadline expires', async () => {
    txMock.game.findUnique.mockResolvedValueOnce({
      phase: 'VOTING',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
    });
  
    const { gameId } = mockRoundResolution([11, 11, 12]);
  
    prismaMock.game.findUnique.mockResolvedValueOnce({
      phase: 'VOTING',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
    });
  
    const changed = await service.advancePhaseIfExpired(
      gameId,
      dbDeadline.getTime(),
    );
  
    expect(changed).toBe(true);
    expect(txMock.gameRound.update).toHaveBeenCalledTimes(1);
  });

  it('gives discussion its full duration after a delayed transition', async () => {
    const gameId = randomUUID();
    const roomId = randomUUID();

    // The backend processes the transition 3 minutes late.
    const nowMs = dbDeadline.getTime() + 180_000;
    const expectedDeadline = new Date(nowMs + 90_000);

    prismaMock.game.findUnique.mockResolvedValueOnce({
      roomId,
      currentRoundNumber: 1,
      phase: 'CLUE_SUBMISSION',
      phaseEndsAt: dbDeadline,
    });

    prismaMock.game.updateMany.mockResolvedValueOnce({
      count: 1,
    });

    const changed = await service.advancePhaseIfExpired(
      gameId,
      nowMs,
    );

    expect(changed).toBe(true);

    expect(prismaMock.game.updateMany).toHaveBeenCalledWith({
      where: {
        id: gameId,
        phase: 'CLUE_SUBMISSION',
        currentRoundNumber: 1,
        phaseEndsAt: dbDeadline,
      },
      data: {
        phase: 'DISCUSSION',
        phaseEndsAt: expectedDeadline,
      },
    });

    expect(eventsMock.publish).toHaveBeenCalledTimes(1);

    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.phase_changed',
      roomId,
      payload: {
        gameId,
        phase: 'DISCUSSION',
        roundNumber: 1,
        phaseEndsAt: expectedDeadline.toISOString(),
      },
    });
  });

  it('gives voting its full duration after a delayed transition', async () => {
    const gameId = randomUUID();
    const roomId = randomUUID();

    const nowMs = dbDeadline.getTime() + 180_000;
    const expectedDeadline = new Date(nowMs + 30_000);

    prismaMock.game.findUnique.mockResolvedValueOnce({
      roomId,
      currentRoundNumber: 1,
      phase: 'DISCUSSION',
      phaseEndsAt: dbDeadline,
    });

    prismaMock.game.updateMany.mockResolvedValueOnce({
      count: 1,
    });

    const changed = await service.advancePhaseIfExpired(
      gameId,
      nowMs,
    );

    expect(changed).toBe(true);

    expect(prismaMock.game.updateMany).toHaveBeenCalledWith({
      where: {
        id: gameId,
        phase: 'DISCUSSION',
        currentRoundNumber: 1,
        phaseEndsAt: dbDeadline,
      },
      data: {
        phase: 'VOTING',
        phaseEndsAt: expectedDeadline,
      },
    });

    expect(eventsMock.publish).toHaveBeenCalledTimes(1);

    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.phase_changed',
      roomId,
      payload: {
        gameId,
        phase: 'VOTING',
        roundNumber: 1,
        phaseEndsAt: expectedDeadline.toISOString(),
      },
    });
  });

  // ==========================================
  // 5. PRIVATE VOTING

  // ==========================================

  it('accepts a valid private vote', async () => {
    mockVotingDatabase();
    const gameId = randomUUID();
    const time = dbDeadline.getTime() - 1000;
    const result = await service.submitVote(
      gameId, 1, 2, time
    );
    expect(result).toBeUndefined();
    expect(prismaMock.vote.create).toHaveBeenCalledWith({
      data: {
        roundId: 99,
        voterGamePlayerId: 77,
        targetGamePlayerId: 88,
        submittedAt: new Date(time),
      },
    });
  });

  it('allows self-voting', async () => {
    // The voter and target have the same GamePlayer ID.
    mockVotingDatabase(77);
    await service.submitVote(
      randomUUID(),
      1,
      1,
      dbDeadline.getTime() - 1000,
    );
    expect(prismaMock.vote.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        voterGamePlayerId: 77,
        targetGamePlayerId: 77,
      }),
    });
  });

  it('rejects a second vote in the same round', async () => {
    mockVotingDatabase();
    prismaMock.vote.create.mockReset();
    prismaMock.vote.create.mockRejectedValueOnce({
      code: 'P2002',
    });
    await expect(
      service.submitVote(
        randomUUID(),
        1,
        2,
        dbDeadline.getTime() - 1000,
      )
    ).rejects.toThrow('VOTE_ALREADY_SUBMITTED');
    expect(txMock.gamePlayer.count).not.toHaveBeenCalled();
    expect(txMock.game.updateMany).not.toHaveBeenCalled();
    expect(eventsMock.publish).not.toHaveBeenCalled();
  });

  it('rejects voting outside the VOTING phase', async () => {
    prismaMock.game.findUnique.mockResolvedValueOnce({
      phase: 'DISCUSSION',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
    });
    await expect(
      service.submitVote(
        randomUUID(),
        1,
        2,
        dbDeadline.getTime() - 1000,
      )
    ).rejects.toThrow('INVALID_PHASE');
    expect(prismaMock.vote.create).not.toHaveBeenCalled();
  });

  it('rejects votes at the deadline', async () => {
    mockVotingDatabase();
    await expect(
      service.submitVote(
        randomUUID(),
        1,
        2,
        dbDeadline.getTime(),
      )
    ).rejects.toThrow('PHASE_EXPIRED');
    expect(prismaMock.vote.create).not.toHaveBeenCalled();
  });

  it('rejects a voter outside the game', async () => {
    prismaMock.game.findUnique.mockResolvedValueOnce({
      phase: 'VOTING',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
    });
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.submitVote(
        randomUUID(),
        99,
        2,
        dbDeadline.getTime() - 1000,
      )
    ).rejects.toThrow('NOT_GAME_PARTICIPANT');
    expect(prismaMock.vote.create).not.toHaveBeenCalled();
  });

  it('rejects a disconnected voter', async () => {
    mockVotingDatabase();
    // Replace the voter with a disconnected player.
    prismaMock.gamePlayer.findUnique.mockReset();
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ACTIVE',
      connectionStatus: 'DISCONNECTED',
    });
    await expect(
      service.submitVote(
        randomUUID(),
        1,
        2,
        dbDeadline.getTime() - 1000,
      )
    ).rejects.toThrow('VOTER_NOT_ELIGIBLE');
    expect(prismaMock.vote.create).not.toHaveBeenCalled();
  });

  it('rejects an eliminated voter', async () => {
    mockVotingDatabase();
    prismaMock.gamePlayer.findUnique.mockReset();
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ELIMINATED',
      connectionStatus: 'CONNECTED',
    });
    await expect(
      service.submitVote(
        randomUUID(),
        1,
        2,
        dbDeadline.getTime() - 1000,
      )
    ).rejects.toThrow('VOTER_NOT_ELIGIBLE');
  });

  it('rejects a target outside the game', async () => {
    mockVotingDatabase();
    // The voter exists, but the target doesn't.
    prismaMock.gamePlayer.findUnique.mockReset();
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ACTIVE',
      connectionStatus: 'CONNECTED',
    });
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.submitVote(
        randomUUID(),
        1,
        99,
        dbDeadline.getTime() - 1000,
      )
    ).rejects.toThrow('INVALID_VOTE_TARGET');
    expect(prismaMock.vote.create).not.toHaveBeenCalled();
  });

  it('rejects an eliminated target', async () => {
    mockVotingDatabase();
    prismaMock.gamePlayer.findUnique.mockReset();
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ACTIVE',
      connectionStatus: 'CONNECTED',
    });
    prismaMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 88,
      participationStatus: 'ELIMINATED',
    });
    await expect(
      service.submitVote(
        randomUUID(),
        1,
        2,
        dbDeadline.getTime() - 1000,
      )
    ).rejects.toThrow('INVALID_VOTE_TARGET');
    expect(prismaMock.vote.create).not.toHaveBeenCalled();
  });

  it('rejects voting in an unknown game', async () => {
    await expect(
      service.submitVote(
        randomUUID(),
        1,
        2,
      )
    ).rejects.toThrow('GAME_NOT_FOUND');
    expect(prismaMock.vote.create).not.toHaveBeenCalled();
  });

  it('keeps voting open when active players are not ready', async () => {
      const gameId = randomUUID();

      mockVotingDatabase();

      txMock.gamePlayer.count.mockResolvedValueOnce(1);

      await service.submitVote(
        gameId,
        1,
        2,
        dbDeadline.getTime() - 10_000,
      );

      expect(txMock.gamePlayer.count).toHaveBeenCalledWith({
        where: {
          gameId,
          participationStatus: 'ACTIVE',
          OR: [
            {
              connectionStatus: 'DISCONNECTED',
            },
            {
              votesCast: {
                none: {
                  roundId: 99,
                },
              },
            },
          ],
        },
      });

      expect(txMock.game.updateMany).not.toHaveBeenCalled();
      expect(txMock.gameRound.update).not.toHaveBeenCalled();
      expect(txMock.vote.findMany).not.toHaveBeenCalled();
      expect(eventsMock.publish).not.toHaveBeenCalled();
    });

    function mockEarlyVotingResolution(
    voteTargets: number[],
  ) {
    // First game read: submitVote()
    txMock.game.findUnique.mockResolvedValueOnce({
      phase: 'VOTING',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
    });

    // Final voter
    txMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 13,
      participationStatus: 'ACTIVE',
      connectionStatus: 'CONNECTED',
    });

    // Voting target
    txMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 11,
      participationStatus: 'ACTIVE',
    });

    txMock.gameRound.findUnique.mockResolvedValueOnce({
      id: 101,
    });

    txMock.vote.create.mockResolvedValueOnce({});

    // All active players have voted and are connected
    txMock.gamePlayer.count.mockResolvedValueOnce(0);

    // Second game read and existing resolution mocks
    return mockRoundResolution(voteTargets);
  }

  it('finishes the game early when the final vote eliminates the Spy', async () => {
    const { gameId, roomId } =
      mockEarlyVotingResolution([11, 12, 11]);

    const nowMs = dbDeadline.getTime() - 10_000;

    await service.submitVote(
      gameId,
      3,
      1,
      nowMs,
    );

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);

    expect(txMock.game.updateMany).toHaveBeenCalledWith({
      where: {
        id: gameId,
        phase: 'VOTING',
        phaseEndsAt: dbDeadline,
      },
      data: {
        phase: 'FINISHED',
        currentRoundNumber: 1,
        phaseEndsAt: null,
        winner: 'DETECTIVES',
        terminationReason: null,
        endedAt: new Date(nowMs),
      },
    });

    expect(txMock.gamePlayer.update).toHaveBeenCalledWith({
      where: {
        id: 11,
      },
      data: {
        participationStatus: 'ELIMINATED',
      },
    });

    expect(txMock.gameRound.create).not.toHaveBeenCalled();

    expect(eventsMock.publish).toHaveBeenCalledTimes(3);

    expect(eventsMock.publish).toHaveBeenLastCalledWith({
      name: 'game.ended',
      roomId,
      payload: {
        gameId,
        roomId,
        status: 'FINISHED',
        winner: 'DETECTIVES',
        reason: null,
        endedAt: new Date(nowMs).toISOString(),
      },
    });
  });

  it('starts the next round early when all votes result in a tie', async () => {
    const { gameId, roomId } =
      mockEarlyVotingResolution([12, 13, 11]);

    const nowMs = dbDeadline.getTime() - 10_000;
    const expectedDeadline = new Date(nowMs + 60_000);

    await service.submitVote(
      gameId,
      3,
      1,
      nowMs,
    );

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);

    expect(txMock.game.updateMany).toHaveBeenCalledWith({
      where: {
        id: gameId,
        phase: 'VOTING',
        phaseEndsAt: dbDeadline,
      },
      data: {
        phase: 'CLUE_SUBMISSION',
        currentRoundNumber: 2,
        phaseEndsAt: expectedDeadline,
        winner: null,
        terminationReason: null,
        endedAt: null,
      },
    });

    expect(txMock.gamePlayer.update).not.toHaveBeenCalled();

    expect(txMock.gameRound.create).toHaveBeenCalledWith({
      data: {
        gameId,
        number: 2,
      },
    });

    expect(eventsMock.publish).toHaveBeenCalledTimes(2);

    expect(eventsMock.publish).toHaveBeenLastCalledWith({
      name: 'game.phase_changed',
      roomId,
      payload: {
        gameId,
        phase: 'CLUE_SUBMISSION',
        roundNumber: 2,
        phaseEndsAt: expectedDeadline.toISOString(),
      },
    });
  });

  it('does not publish events when early round resolution fails', async () => {
    const { gameId } =
      mockEarlyVotingResolution([11, 12, 11]);

    txMock.game.updateMany.mockReset();

    txMock.game.updateMany.mockResolvedValueOnce({
      count: 0,
    });

    await expect(
      service.submitVote(
        gameId,
        3,
        1,
        dbDeadline.getTime() - 10_000,
      ),
    ).rejects.toThrow('ROUND_ALREADY_RESOLVED');

    expect(txMock.gameRound.update).not.toHaveBeenCalled();
    expect(txMock.gamePlayer.update).not.toHaveBeenCalled();
    expect(eventsMock.publish).not.toHaveBeenCalled();
  });

  it('does not report round creation errors as duplicate votes', async () => {
    const { gameId } =
      mockEarlyVotingResolution([12, 13, 11]);

    const databaseError = {
      code: 'P2002',
    };

    txMock.gameRound.create.mockReset();
    txMock.gameRound.create.mockRejectedValueOnce(databaseError);

    await expect(
      service.submitVote(
        gameId,
        3,
        1,
        dbDeadline.getTime() - 10_000,
      ),
    ).rejects.toMatchObject({
      message: 'NEXT_ROUND_CONFLICT',
      cause: databaseError,
    });

    expect(eventsMock.publish).not.toHaveBeenCalled();
  });
// ==========================================
// 6. ROUND RESOLUTION AND VICTORY
// ==========================================

  it('Detectives win when the Spy is eliminated', async () => {
    const { gameId, roomId } =
      mockRoundResolution([11, 11, 12]);
    const result = await service.resolveRound(
      gameId,
      dbDeadline.getTime()
    );
    expect(result.outcome).toBe('ELIMINATED');
    expect(result.eliminatedUserId).toBe(1);
    expect(result.eliminatedRole).toBe('SPY');
    expect(result.nextPhase).toBe('FINISHED');
    expect(result.finalResult).toEqual({
      gameId,
      roomId,
      status: 'FINISHED',
      winner: 'DETECTIVES',
      reason: null,
      endedAt: dbDeadline.toISOString(),
    });
    expect(txMock.gamePlayer.update).toHaveBeenCalledWith({
      where: { id: 11 },
      data: {
        participationStatus: 'ELIMINATED',
      },
    });
    expect(txMock.gameRound.create).not.toHaveBeenCalled();
  });

  it('counts votes against a disconnected Spy before departures', async () => {
    // Create three players, with the Spy disconnected.
    const players = players3.map(player =>
      player.role === 'SPY'
        ? { ...player, connectionStatus: 'DISCONNECTED' }
        : player
    );

    // Both Detectives vote for the Spy (GamePlayer ID 11).
    const { gameId } = mockRoundResolution(
      [11, 11],
      players
    );

    // Voting deadline has expired.
    const result = await service.resolveRound(
      gameId,
      dbDeadline.getTime()
    );

    // Voting must resolve before checking disconnections.
    expect(result.outcome).toBe('ELIMINATED');
    expect(result.eliminatedUserId).toBe(1);
    expect(result.nextPhase).toBe('FINISHED');

    // Detectives must win, not terminate.
    expect(result.finalResult?.winner).toBe('DETECTIVES');
    expect(result.finalResult?.reason).toBeNull();

    // No disconnection departures after a normal victory.
    expect(result.departedUserIds).toEqual([]);
  });

  it('eliminates a disconnected Detective without marking them departed', async () => {
    const players = players3.map(player =>
      player.id === 12
        ? { ...player, connectionStatus: 'DISCONNECTED' }
        : player
    );

    // Both remaining players voted for the disconnected Detective.
    const { gameId } = mockRoundResolution([12, 12], players);

    const result = await service.resolveRound(
      gameId,
      dbDeadline.getTime()
    );

    expect(result.outcome).toBe('ELIMINATED');
    expect(result.eliminatedUserId).toBe(2);
    expect(result.nextPhase).toBe('FINISHED');
    expect(result.finalResult?.winner).toBe('SPY');

    expect(result.departedUserIds).toEqual([]);

    expect(txMock.gamePlayer.update).toHaveBeenCalledWith({
      where: { id: 12 },
      data: { participationStatus: 'ELIMINATED' },
    });

    expect(txMock.gamePlayer.updateMany).not.toHaveBeenCalled();
  });

  it('terminates after recording a tie when the Spy remains disconnected', async () => {
    const players = players3.map(player =>
      player.role === 'SPY'
        ? { ...player, connectionStatus: 'DISCONNECTED' }
        : player
    );

    // One vote for the Spy, one for a Detective: tie.
    const { gameId } = mockRoundResolution([11, 12], players);

    const result = await service.resolveRound(
      gameId,
      dbDeadline.getTime()
    );

    expect(result.outcome).toBe('TIE');
    expect(result.eliminatedUserId).toBeNull();

    // No voting winner, so the Spy's disconnection causes termination.
    expect(result.nextPhase).toBe('TERMINATED');
    expect(result.finalResult?.winner).toBeNull();
    expect(result.finalResult?.reason).toBe('SPY_DEPARTED');

    expect(result.departedUserIds).toEqual([1]);

    // The voting outcome must still be saved.
    expect(txMock.gameRound.update).toHaveBeenCalledWith({
      where: { id: 101 },
      data: {
        outcome: 'TIE',
        eliminatedGamePlayerId: null,
        resolvedAt: dbDeadline,
      },
    });
  });

  it('Spy wins when Detective elimination leaves two players', async () => {
    const { gameId } =
      mockRoundResolution([12, 12, 11]);
    const result = await service.resolveRound(
      gameId,
      dbDeadline.getTime()
    );
    expect(result.eliminatedUserId).toBe(2);
    expect(result.eliminatedRole).toBe('DETECTIVE');
    expect(result.nextPhase).toBe('FINISHED');
    expect(result.finalResult?.winner).toBe('SPY');
  });

  it('continues after Detective elimination with four players', async () => {
    const players4 = [
      ...players3,
      {
        id: 14,
        userId: 4,
        role: 'DETECTIVE',
        participationStatus: 'ACTIVE',
        connectionStatus: 'CONNECTED',
      },
    ];
    const { gameId } =
      mockRoundResolution([12, 12, 11, 13], players4);
    const result = await service.resolveRound(
      gameId,
      dbDeadline.getTime()
    );
    expect(result.outcome).toBe('ELIMINATED');
    expect(result.eliminatedUserId).toBe(2);
    expect(result.nextPhase).toBe('CLUE_SUBMISSION');
    expect(result.finalResult).toBeNull();
    expect(txMock.gameRound.create).toHaveBeenCalledWith({
      data: {
        gameId,
        number: 2,
      },
    });
  });

  it('handles a tie without eliminating anyone', async () => {
    const { gameId } =
      mockRoundResolution([11, 12, 13]);
    const result = await service.resolveRound(
      gameId,
      dbDeadline.getTime()
    );
    expect(result.outcome).toBe('TIE');
    expect(result.eliminatedUserId).toBeNull();
    expect(result.nextPhase).toBe('CLUE_SUBMISSION');
    expect(txMock.gamePlayer.update).not.toHaveBeenCalled();
    expect(txMock.gameRound.create).toHaveBeenCalled();
  });

  it('handles a round with no votes', async () => {
    const { gameId } = mockRoundResolution([]);
    const result = await service.resolveRound(
      gameId,
      dbDeadline.getTime()
    );
    expect(result.outcome).toBe('NO_VOTES');
    expect(result.eliminatedUserId).toBeNull();
    expect(result.nextPhase).toBe('CLUE_SUBMISSION');
    expect(result.finalResult).toBeNull();
  });

  it('terminates with no winner if the Spy departed', async () => {
    const disconnectedPlayers = players3.map(player =>
      player.role === 'SPY'
        ? { ...player, connectionStatus: 'DISCONNECTED' }
        : player
    );
    const { gameId } =
      mockRoundResolution([], disconnectedPlayers);
    const result = await service.resolveRound(
      gameId,
      dbDeadline.getTime()
    );
    expect(result.nextPhase).toBe('TERMINATED');
    expect(result.outcome).toBe('NO_VOTES');
    expect(result.departedUserIds).toEqual([1]);
    expect(result.finalResult?.winner).toBeNull();
    expect(result.finalResult?.reason).toBe('SPY_DEPARTED');
    expect(txMock.gamePlayer.updateMany).toHaveBeenCalled();
    expect(txMock.gameRound.update).toHaveBeenCalled();
  });

  it('terminates if departures leave fewer than three players', async () => {
    const disconnectedPlayers = players3.map(player =>
      player.id === 12
        ? { ...player, connectionStatus: 'DISCONNECTED' }
        : player
    );
    const { gameId } =
      mockRoundResolution([], disconnectedPlayers);
    const result = await service.resolveRound(
      gameId,
      dbDeadline.getTime()
    );
    expect(result.nextPhase).toBe('TERMINATED');
    expect(result.finalResult?.winner).toBeNull();
    expect(result.finalResult?.reason).toBe(
      'INSUFFICIENT_PLAYERS'
    );
  });

  it('rejects resolution before the voting deadline', async () => {
    const { gameId } =
      mockRoundResolution([11, 11, 12]);
    await expect(
      service.resolveRound(
        gameId,
        dbDeadline.getTime() - 1
      )
    ).rejects.toThrow('PHASE_NOT_EXPIRED');
    expect(txMock.game.updateMany).not.toHaveBeenCalled();
  });

  it('rejects resolution when the phase changed concurrently', async () => {
    const { gameId } =
      mockRoundResolution([11, 11, 12]);
    txMock.game.updateMany.mockReset();
    txMock.game.updateMany.mockResolvedValueOnce({
      count: 0,
    });
    await expect(
      service.resolveRound(
        gameId,
        dbDeadline.getTime()
      )
    ).rejects.toThrow('ROUND_ALREADY_RESOLVED');
    expect(txMock.gameRound.update).not.toHaveBeenCalled();
    expect(txMock.gamePlayer.update).not.toHaveBeenCalled();
  });

  it('publishes the first phase after game creation', async () => {
    const roomId = randomUUID();
    const result = await service.startGame({
      roomId,
      participantIds: [1, 2, 3],
    });
    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.phase_changed',
      roomId,
      payload: {
        gameId: result.gameId,
        phase: 'CLUE_SUBMISSION',
        roundNumber: 1,
        phaseEndsAt: result.phaseEndsAt,
      },
    });
  });

  it('publishes accepted clues without revealing the word', async () => {
    const roomId = randomUUID();
    const gameId = randomUUID();
    mockClueDatabase(roomId);
    await service.submitClue(
      gameId,
      1,
      '  Beach  ',
      dbDeadline.getTime() - 1000,
    );
    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.clue_submitted',
      roomId,
      payload: {
        gameId,
        roundNumber: 1,
        userId: 1,
        clue: 'Beach',
      },
    });
    const event = eventsMock.publish.mock.calls[0][0];
    expect(event.payload).not.toHaveProperty('secretWord');
  });

  it('does not publish a phase change when update fails', async () => {
    prismaMock.game.findUnique.mockResolvedValueOnce({
      roomId: randomUUID(),
      phase: 'CLUE_SUBMISSION',
      currentRoundNumber: 1,
      phaseEndsAt: dbDeadline,
    });
    prismaMock.game.updateMany.mockResolvedValueOnce({
      count: 0,
    });
    const changed = await service.advancePhaseIfExpired(
      randomUUID(),
      dbDeadline.getTime(),
    );
    expect(changed).toBe(false);
    expect(eventsMock.publish).not.toHaveBeenCalled();
  });

  it('publishes round resolution and the final result', async () => {
    const { gameId, roomId } =
      mockRoundResolution([11, 11, 12]);
    await service.resolveRound(
      gameId,
      dbDeadline.getTime(),
    );
    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.round_resolved',
      roomId,
      payload: {
        gameId,
        roundNumber: 1,
        outcome: 'ELIMINATED',
        eliminatedUserId: 1,
        eliminatedRole: 'SPY',
      },
    });
    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.ended',
      roomId,
      payload: {
        gameId,
        roomId,
        status: 'FINISHED',
        winner: 'DETECTIVES',
        reason: null,
        endedAt: dbDeadline.toISOString(),
      },
    });
  });

  // ==========================================
  // 7. CONNECTION MANAGEMENT

  // ==========================================

  it('retries a connection update after a transaction conflict', async () => {
    const gameId = randomUUID();
    const roomId = mockConnectionDatabase('CONNECTED');

    // Simulate a temporary transaction conflict.
    prismaMock.$transaction.mockRejectedValueOnce({
      code: 'P2034',
    });

    await service.markDisconnected(gameId, 1);

    // One failed attempt and one successful attempt.
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);

    // Publish only after the successful transaction.
    expect(eventsMock.publish).toHaveBeenCalledTimes(1);

    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.player_updated',
      roomId,
      payload: {
        gameId,
        userId: 1,
        connectionStatus: 'DISCONNECTED',
      },
    });
  });


  it('marks an active player as disconnected', async () => {
    const gameId = randomUUID();
    const roomId = mockConnectionDatabase('CONNECTED');
    await service.markDisconnected(gameId, 1);
    expect(txMock.gamePlayer.updateMany).toHaveBeenCalledWith({
      where: {
        id: 77,
        gameId,
        participationStatus: 'ACTIVE',
        connectionStatus: 'CONNECTED',
      },
      data: {
        connectionStatus: 'DISCONNECTED',
      },
    });
    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.player_updated',
      roomId,
      payload: {
        gameId,
        userId: 1,
        connectionStatus: 'DISCONNECTED',
      },
    });
    expect(eventsMock.publish).toHaveBeenCalledTimes(1);
  });

  it('reconnects a player and restores their private state', async () => {
    const gameId = randomUUID();
    const roomId = mockConnectionDatabase('DISCONNECTED');
    // The existing getPlayerState() is tested separately.
    const privateState = {
      gameId,
      role: 'DETECTIVE',
      secretWord: 'Ocean',
    } as Awaited<ReturnType<GameService['getPlayerState']>>;
    const stateMethod = vi.spyOn(service, 'getPlayerState')
      .mockResolvedValueOnce(privateState);
    const result = await service.reconnectPlayer(gameId, 1);
    expect(stateMethod).toHaveBeenCalledWith(gameId, 1);
    expect(result).toEqual(privateState);
    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.player_updated',
      roomId,
      payload: {
        gameId,
        userId: 1,
        connectionStatus: 'CONNECTED',
      },
    });
    // The public event does not reveal the secret word.
    expect(eventsMock.publish.mock.calls[0][0].payload)
      .not.toHaveProperty('secretWord');
  });

  it('does not publish duplicate disconnection events', async () => {
    mockConnectionDatabase('DISCONNECTED');
    await service.markDisconnected(randomUUID(), 1);
    expect(txMock.gamePlayer.updateMany)
      .not.toHaveBeenCalled();
    expect(eventsMock.publish).not.toHaveBeenCalled();
  });

  it('rejects a player who does not belong to the game', async () => {
    mockConnectionDatabase('CONNECTED');
    txMock.gamePlayer.findUnique.mockReset();
    txMock.gamePlayer.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.markDisconnected(randomUUID(), 99)
    ).rejects.toThrow('NOT_GAME_PARTICIPANT');
    expect(eventsMock.publish).not.toHaveBeenCalled();
  });

  it('rejects reconnection after permanent departure', async () => {
    mockConnectionDatabase('DISCONNECTED');
    txMock.gamePlayer.findUnique.mockReset();
    txMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'DEPARTED',
      connectionStatus: 'DISCONNECTED',
    });
    await expect(
      service.reconnectPlayer(randomUUID(), 1)
    ).rejects.toThrow('PLAYER_NOT_ACTIVE');
    expect(txMock.gamePlayer.updateMany)
      .not.toHaveBeenCalled();
  });

  it('rejects reconnection after the voting deadline', async () => {
    mockConnectionDatabase('DISCONNECTED', 'VOTING');
    await expect(
      service.reconnectPlayer(
        randomUUID(),
        1,
        dbDeadline.getTime(),
      )
    ).rejects.toThrow('ROUND_CLOSING');
    expect(txMock.gamePlayer.updateMany)
      .not.toHaveBeenCalled();
  });

  it('allows an already connected player to retrieve state after the voting deadline', async () => {
    const gameId = randomUUID();

    mockConnectionDatabase('CONNECTED', 'VOTING');

    const privateState = {
      gameId,
      role: 'DETECTIVE',
      secretWord: 'Ocean',
    } as Awaited<ReturnType<GameService['getPlayerState']>>;

    const stateSpy = vi.spyOn(service, 'getPlayerState')
      .mockResolvedValueOnce(privateState);

    const result = await service.reconnectPlayer(
      gameId,
      1,
      dbDeadline.getTime() + 1000,
    );

    expect(result).toEqual(privateState);
    expect(stateSpy).toHaveBeenCalledWith(gameId, 1);

    expect(txMock.gamePlayer.updateMany).not.toHaveBeenCalled();
    expect(eventsMock.publish).not.toHaveBeenCalled();
  });

  it('rejects a departed player even when the connection status is unchanged', async () => {
    const gameId = randomUUID();

    mockConnectionDatabase('CONNECTED', 'VOTING');

    txMock.gamePlayer.findUnique.mockReset();
    txMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'DEPARTED',
      connectionStatus: 'CONNECTED',
    });

    await expect(
      service.reconnectPlayer(
        gameId,
        1,
        dbDeadline.getTime() + 1000,
      ),
    ).rejects.toThrow('PLAYER_NOT_ACTIVE');

    expect(txMock.gamePlayer.updateMany).not.toHaveBeenCalled();
    expect(eventsMock.publish).not.toHaveBeenCalled();
  });

  it('allows disconnection after the voting deadline', async () => {
    const gameId = randomUUID();
    const roomId = mockConnectionDatabase('CONNECTED', 'VOTING');

    await service.markDisconnected(
      gameId,
      1,
      dbDeadline.getTime(),
    );

    expect(txMock.gamePlayer.updateMany).toHaveBeenCalledWith({
      where: {
        id: 77,
        gameId,
        participationStatus: 'ACTIVE',
        connectionStatus: 'CONNECTED',
      },
      data: {
        connectionStatus: 'DISCONNECTED',
      },
    });

    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.player_updated',
      roomId,
      payload: {
        gameId,
        userId: 1,
        connectionStatus: 'DISCONNECTED',
      },
    });
  });

  it('allows an eliminated spectator to disconnect after the voting deadline', async () => {
    const gameId = randomUUID();

    mockConnectionDatabase('CONNECTED', 'VOTING');

    txMock.gamePlayer.findUnique.mockReset();
    txMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ELIMINATED',
      connectionStatus: 'CONNECTED',
    });

    await service.markDisconnected(
      gameId,
      1,
      dbDeadline.getTime(),
    );

    expect(txMock.gamePlayer.updateMany).toHaveBeenCalledWith({
      where: {
        id: 77,
        gameId,
        participationStatus: 'ELIMINATED',
        connectionStatus: 'CONNECTED',
      },
      data: {
        connectionStatus: 'DISCONNECTED',
      },
    });

    expect(eventsMock.publish).toHaveBeenCalledTimes(1);
  });

  it('ignores repeated disconnection after the voting deadline', async () => {
    mockConnectionDatabase('DISCONNECTED', 'VOTING');

    await expect(
      service.markDisconnected(
        randomUUID(),
        1,
        dbDeadline.getTime(),
      ),
    ).resolves.toBeUndefined();

    expect(txMock.gamePlayer.updateMany).not.toHaveBeenCalled();
    expect(eventsMock.publish).not.toHaveBeenCalled();
  });

  it('allows an eliminated spectator to reconnect after the voting deadline', async () => {
    const gameId = randomUUID();
    const roomId = mockConnectionDatabase('DISCONNECTED', 'VOTING');

    txMock.gamePlayer.findUnique.mockReset();
    txMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ELIMINATED',
      connectionStatus: 'DISCONNECTED',
    });

    const privateState = {
      gameId,
      role: 'DETECTIVE',
    } as Awaited<ReturnType<GameService['getPlayerState']>>;

    const stateSpy = vi.spyOn(service, 'getPlayerState')
      .mockResolvedValueOnce(privateState);

    const result = await service.reconnectPlayer(
      gameId,
      1,
      dbDeadline.getTime(),
    );

    expect(result).toEqual(privateState);
    expect(stateSpy).toHaveBeenCalledWith(gameId, 1);

    expect(txMock.gamePlayer.updateMany).toHaveBeenCalledWith({
      where: {
        id: 77,
        gameId,
        participationStatus: 'ELIMINATED',
        connectionStatus: 'DISCONNECTED',
      },
      data: {
        connectionStatus: 'CONNECTED',
      },
    });

    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.player_updated',
      roomId,
      payload: {
        gameId,
        userId: 1,
        connectionStatus: 'CONNECTED',
      },
    });
  });

  it('rejects connection changes after the game ends', async () => {
    txMock.game.findUnique.mockResolvedValueOnce({
      roomId: randomUUID(),
      phase: 'FINISHED',
      phaseEndsAt: null,
    });
    await expect(
      service.markDisconnected(randomUUID(), 1)
    ).rejects.toThrow('GAME_NOT_ACTIVE');
    expect(txMock.gamePlayer.updateMany)
      .not.toHaveBeenCalled();
  });

  it('does not publish an event if the database update fails', async () => {
    mockConnectionDatabase('CONNECTED');
    txMock.gamePlayer.updateMany.mockReset();
    txMock.gamePlayer.updateMany.mockResolvedValueOnce({
      count: 0,
    });
    await expect(
      service.markDisconnected(randomUUID(), 1)
    ).rejects.toThrow('CONNECTION_STATE_CHANGED');
    expect(eventsMock.publish).not.toHaveBeenCalled();
  });


  it('reconnects an eliminated player as a spectator', async () => {
    const gameId = randomUUID();
    const roomId = mockConnectionDatabase('DISCONNECTED');

    // Simulate an eliminated and disconnected player.
    txMock.gamePlayer.findUnique.mockReset();
    txMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ELIMINATED',
      connectionStatus: 'DISCONNECTED',
    });

    const privateState = {
      gameId,
      role: 'DETECTIVE',
    } as Awaited<ReturnType<GameService['getPlayerState']>>;

    const stateSpy = vi.spyOn(service, 'getPlayerState')
      .mockResolvedValueOnce(privateState);

    const result = await service.reconnectPlayer(gameId, 1);

    expect(result).toEqual(privateState);
    expect(stateSpy).toHaveBeenCalledWith(gameId, 1);

    // Reconnection must only update connectionStatus.
    expect(txMock.gamePlayer.updateMany).toHaveBeenCalledWith({
      where: {
        id: 77,
        gameId,
        participationStatus: 'ELIMINATED',
        connectionStatus: 'DISCONNECTED',
      },
      data: {
        connectionStatus: 'CONNECTED',
      },
    });

    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.player_updated',
      roomId,
      payload: {
        gameId,
        userId: 1,
        connectionStatus: 'CONNECTED',
      },
    });
  });

  
  it('disconnects an eliminated spectator without changing participation status', async () => {
    const gameId = randomUUID();
    const roomId = mockConnectionDatabase('CONNECTED');
  
    txMock.gamePlayer.findUnique.mockReset();
    txMock.gamePlayer.findUnique.mockResolvedValueOnce({
      id: 77,
      participationStatus: 'ELIMINATED',
      connectionStatus: 'CONNECTED',
    });
  
    await service.markDisconnected(gameId, 1);
  
    expect(txMock.gamePlayer.updateMany).toHaveBeenCalledWith({
      where: {
        id: 77,
        gameId,
        participationStatus: 'ELIMINATED',
        connectionStatus: 'CONNECTED',
      },
      data: {
        connectionStatus: 'DISCONNECTED',
      },
    });
  
    expect(eventsMock.publish).toHaveBeenCalledWith({
      name: 'game.player_updated',
      roomId,
      payload: {
        gameId,
        userId: 1,
        connectionStatus: 'DISCONNECTED',
      },
    });
  });


// ==========================================
// PART 13B — TEST HELPERS
// ==========================================
const leavePlayers4 = [
  ...players3,
  {
    id: 14,
    userId: 4,
    role: 'DETECTIVE',
    participationStatus: 'ACTIVE',
    connectionStatus: 'CONNECTED',
  },
];
function mockLeaveDatabase(
  players = players3,
  phase:
    | 'DISCUSSION'
    | 'FINISHED'
    | 'TERMINATED' = 'DISCUSSION',
) {
  const gameId = randomUUID();
  const roomId = randomUUID();
  txMock.game.findUnique.mockResolvedValueOnce({
    roomId,
    phase,
    players,
  });
  txMock.gamePlayer.updateMany.mockResolvedValueOnce({
    count: 1,
  });
  txMock.game.updateMany.mockResolvedValueOnce({
    count: 1,
  });
  return { gameId, roomId };
}
// ==========================================
// 8. INTENTIONAL LEAVING
// ==========================================
it('retries leaveGame after a transaction conflict', async () => {
  const { gameId, roomId } = mockLeaveDatabase();

  prismaMock.$transaction.mockRejectedValueOnce({
    code: 'P2034',
  });

  const result = await service.leaveGame(
    gameId,
    1,
    dbDeadline.getTime(),
  );

  expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
  expect(result.changed).toBe(true);
  expect(result.finalResult?.reason).toBe('SPY_DEPARTED');

  expect(eventsMock.publish).toHaveBeenCalledTimes(2);

  expect(eventsMock.publish).toHaveBeenNthCalledWith(1, {
    name: 'game.player_updated',
    roomId,
    payload: {
      gameId,
      userId: 1,
      participationStatus: 'DEPARTED',
    },
  });

  expect(eventsMock.publish).toHaveBeenNthCalledWith(2, {
    name: 'game.ended',
    roomId,
    payload: result.finalResult,
  });
});

it('does not retry leaveGame for non-retryable errors', async () => {
  const gameId = randomUUID();
  const error = new Error('GAME_NOT_FOUND');

  prismaMock.$transaction.mockRejectedValueOnce(error);

  await expect(
    service.leaveGame(gameId, 1, dbDeadline.getTime()),
  ).rejects.toThrow('GAME_NOT_FOUND');

  expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  expect(eventsMock.publish).not.toHaveBeenCalled();
});

it('rejects leaveGame after exhausting transaction retries', async () => {
  const gameId = randomUUID();
  const error = { code: 'P2034' };

  prismaMock.$transaction.mockRejectedValue(error);

  await expect(
    service.leaveGame(gameId, 1, dbDeadline.getTime()),
  ).rejects.toEqual(error);

  expect(prismaMock.$transaction).toHaveBeenCalledTimes(3);
  expect(eventsMock.publish).not.toHaveBeenCalled();
});

it('terminates immediately when the Spy leaves', async () => {
  const { gameId, roomId } = mockLeaveDatabase();
  const result = await service.leaveGame(
    gameId,
    1, // Spy
    dbDeadline.getTime(),
  );
  expect(result.changed).toBe(true);
  expect(result.finalResult).toEqual({
    gameId,
    roomId,
    status: 'TERMINATED',
    winner: null,
    reason: 'SPY_DEPARTED',
    endedAt: dbDeadline.toISOString(),
  });
  expect(txMock.gamePlayer.updateMany)
    .toHaveBeenCalledWith({
      where: {
        id: 11,
        gameId,
        participationStatus: 'ACTIVE',
      },
      data: {
        participationStatus: 'DEPARTED',
      },
    });
  expect(txMock.game.updateMany)
    .toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          phase: 'TERMINATED',
          terminationReason: 'SPY_DEPARTED',
          winner: null,
          phaseEndsAt: null,
        }),
      }),
    );
  expect(eventsMock.publish).toHaveBeenNthCalledWith(
    1,
    {
      name: 'game.player_updated',
      roomId,
      payload: {
        gameId,
        userId: 1,
        participationStatus: 'DEPARTED',
      },
    },
  );
  expect(eventsMock.publish).toHaveBeenNthCalledWith(
    2,
    {
      name: 'game.ended',
      roomId,
      payload: result.finalResult,
    },
  );
});
it('terminates when a Detective leaves a 3-player game', async () => {
  const { gameId } = mockLeaveDatabase();
  const result = await service.leaveGame(
    gameId,
    2,
    dbDeadline.getTime(),
  );
  expect(result.finalResult?.status).toBe('TERMINATED');
  expect(result.finalResult?.winner).toBeNull();
  expect(result.finalResult?.reason)
    .toBe('INSUFFICIENT_PLAYERS');
  expect(eventsMock.publish).toHaveBeenCalledTimes(2);
});
it('continues when a Detective leaves a 4-player game', async () => {
  const { gameId, roomId } =
    mockLeaveDatabase(leavePlayers4);
  const result = await service.leaveGame(
    gameId,
    2,
    dbDeadline.getTime(),
  );
  expect(result.changed).toBe(true);
  expect(result.finalResult).toBeNull();
  expect(txMock.game.updateMany)
    .not.toHaveBeenCalled();
  expect(eventsMock.publish).toHaveBeenCalledTimes(1);
  expect(eventsMock.publish).toHaveBeenCalledWith({
    name: 'game.player_updated',
    roomId,
    payload: {
      gameId,
      userId: 2,
      participationStatus: 'DEPARTED',
    },
  });
});
it('does not count temporary disconnection as departure', async () => {
  const players = leavePlayers4.map(player =>
    player.id === 13
      ? {
          ...player,
          connectionStatus: 'DISCONNECTED',
        }
      : player
  );
  const { gameId } = mockLeaveDatabase(players);
  const result = await service.leaveGame(
    gameId,
    2,
    dbDeadline.getTime(),
  );
  // Three players remain ACTIVE, including the
  // temporarily disconnected player.
  expect(result.finalResult).toBeNull();
  expect(txMock.game.updateMany).not.toHaveBeenCalled();
});
it('ignores repeated leave requests after termination', async () => {
  const players = players3.map(player =>
    player.id === 11
      ? { ...player, participationStatus: 'DEPARTED' }
      : player
  );
  const { gameId } = mockLeaveDatabase(
    players,
    'TERMINATED',
  );
  const result = await service.leaveGame(gameId, 1);
  expect(result.changed).toBe(false);
  expect(result.finalResult).toBeNull();
  expect(txMock.gamePlayer.updateMany)
    .not.toHaveBeenCalled();
  expect(eventsMock.publish)
    .not.toHaveBeenCalled();
});

it('allows an eliminated spectator to leave without affecting the game', async () => {
  const players = [
    ...players3,
    {
      id: 14,
      userId: 4,
      role: 'DETECTIVE',
      participationStatus: 'ELIMINATED',
      connectionStatus: 'CONNECTED',
    },
  ];

  const { gameId, roomId } = mockLeaveDatabase(players);

  const result = await service.leaveGame(gameId, 4);

  expect(result).toEqual({
    gameId,
    roomId,
    departedUserId: 4,
    changed: true,
    finalResult: null,
  });

  expect(txMock.gamePlayer.updateMany).toHaveBeenCalledWith({
    where: {
      id: 14,
      gameId,
      participationStatus: 'ELIMINATED',
    },
    data: {
      participationStatus: 'DEPARTED',
    },
  });

  expect(txMock.game.updateMany).not.toHaveBeenCalled();

  expect(eventsMock.publish).toHaveBeenCalledWith({
    name: 'game.player_updated',
    roomId,
    payload: {
      gameId,
      userId: 4,
      participationStatus: 'DEPARTED',
    },
  });

  expect(eventsMock.publish).toHaveBeenCalledTimes(1);
});

it('rejects a user outside the game', async () => {
  const { gameId } = mockLeaveDatabase();
  await expect(
    service.leaveGame(gameId, 999),
  ).rejects.toThrow('NOT_GAME_PARTICIPANT');
  expect(txMock.gamePlayer.updateMany)
    .not.toHaveBeenCalled();
});
it('rejects leaving after the game has finished', async () => {
  const { gameId } = mockLeaveDatabase(
    players3,
    'FINISHED',
  );
  await expect(
    service.leaveGame(gameId, 1),
  ).rejects.toThrow('GAME_NOT_ACTIVE');
  expect(eventsMock.publish).not.toHaveBeenCalled();
});
it('rejects leaving an unknown game', async () => {
  txMock.game.findUnique.mockResolvedValueOnce(null);
  await expect(
    service.leaveGame(randomUUID(), 1),
  ).rejects.toThrow('GAME_NOT_FOUND');
  expect(eventsMock.publish).not.toHaveBeenCalled();
});
it('does not publish when the player update fails', async () => {
  const { gameId } = mockLeaveDatabase();
  txMock.gamePlayer.updateMany.mockReset();
  txMock.gamePlayer.updateMany.mockResolvedValueOnce({
    count: 0,
  });
  await expect(
    service.leaveGame(gameId, 1),
  ).rejects.toThrow('PLAYER_STATE_CHANGED');
  expect(txMock.game.updateMany).not.toHaveBeenCalled();
  expect(eventsMock.publish).not.toHaveBeenCalled();
});
it('does not publish when game termination fails', async () => {
  const { gameId } = mockLeaveDatabase();
  txMock.game.updateMany.mockReset();
  txMock.game.updateMany.mockResolvedValueOnce({
    count: 0,
  });
  await expect(
    service.leaveGame(gameId, 1),
  ).rejects.toThrow('GAME_STATE_CHANGED');
  expect(eventsMock.publish).not.toHaveBeenCalled();
});
it('retries round resolution without publishing duplicate events', async () => {
  const { gameId } = mockRoundResolution([11, 11, 12]);
  // First transaction fails before any DB operation.
  // The next call uses the normal transaction mock.
  prismaMock.$transaction.mockRejectedValueOnce({
    code: 'P2034',
  });
  const result = await service.resolveRound(
    gameId,
    dbDeadline.getTime(),
  );
  expect(result.nextPhase).toBe('FINISHED');
  expect(result.finalResult?.winner).toBe('DETECTIVES');
  // One rejected attempt + one successful attempt.
  expect(prismaMock.$transaction)
    .toHaveBeenCalledTimes(2);
  // Only the successful transaction produces events.
  expect(eventsMock.publish).toHaveBeenCalledTimes(3);
  expect(eventsMock.publish).toHaveBeenNthCalledWith(
    3,
    {
      name: 'game.ended',
      roomId: result.roomId,
      payload: result.finalResult,
    },
  );
});

// ==========================================
// 9. RESTART RECOVERY
// ==========================================

it.each([
  'CLUE_SUBMISSION',
  'DISCUSSION',
  'VOTING',
])('extends an expired %s deadline during recovery', async (phase) => {
  const gameId = randomUUID();
  const recoveryTimeMs = dbDeadline.getTime() + 60_000;
  const expectedDeadline = new Date(recoveryTimeMs + 30_000);

  txMock.game.findUnique.mockResolvedValueOnce({
    phase,
    phaseEndsAt: dbDeadline,
  });

  txMock.game.updateMany.mockResolvedValueOnce({
    count: 1,
  });

  await service.extendDeadlineForRecovery(
    gameId,
    recoveryTimeMs,
  );

  expect(txMock.game.updateMany).toHaveBeenCalledTimes(1);

  expect(txMock.game.updateMany).toHaveBeenCalledWith({
    where: {
      id: gameId,
      phase,
      phaseEndsAt: dbDeadline,
    },
    data: {
      phaseEndsAt: expectedDeadline,
    },
  });

  expect(eventsMock.publish).not.toHaveBeenCalled();
});

it('extends a deadline when less than 30 seconds remain', async () => {
  const gameId = randomUUID();
  const recoveryTimeMs = dbDeadline.getTime() - 10_000;

  txMock.game.findUnique.mockResolvedValueOnce({
    phase: 'VOTING',
    phaseEndsAt: dbDeadline,
  });

  txMock.game.updateMany.mockResolvedValueOnce({
    count: 1,
  });

  await service.extendDeadlineForRecovery(
    gameId,
    recoveryTimeMs,
  );

  expect(txMock.game.updateMany).toHaveBeenCalledWith({
    where: {
      id: gameId,
      phase: 'VOTING',
      phaseEndsAt: dbDeadline,
    },
    data: {
      phaseEndsAt: new Date(recoveryTimeMs + 30_000),
    },
  });
});

it.each([30_000, 60_000])(
  'preserves the original deadline when %i milliseconds remain',
  async (remainingMs) => {
    const gameId = randomUUID();
    const recoveryTimeMs = dbDeadline.getTime() - remainingMs;

    txMock.game.findUnique.mockResolvedValueOnce({
      phase: 'DISCUSSION',
      phaseEndsAt: dbDeadline,
    });

    await service.extendDeadlineForRecovery(
      gameId,
      recoveryTimeMs,
    );

    expect(txMock.game.updateMany).not.toHaveBeenCalled();
    expect(eventsMock.publish).not.toHaveBeenCalled();
  },
);

it.each(['FINISHED', 'TERMINATED'])(
  'does not modify a %s game during recovery',
  async (phase) => {
    const gameId = randomUUID();

    txMock.game.findUnique.mockResolvedValueOnce({
      phase,
      phaseEndsAt: null,
    });

    await service.extendDeadlineForRecovery(
      gameId,
      dbDeadline.getTime(),
    );

    expect(txMock.game.updateMany).not.toHaveBeenCalled();
    expect(eventsMock.publish).not.toHaveBeenCalled();
  },
);

it('rejects recovery when the game does not exist', async () => {
  txMock.game.findUnique.mockResolvedValueOnce(null);

  await expect(
    service.extendDeadlineForRecovery(
      randomUUID(),
      dbDeadline.getTime(),
    ),
  ).rejects.toThrow('GAME_NOT_FOUND');

  expect(txMock.game.updateMany).not.toHaveBeenCalled();
});

it.each([
  {
    phase: 'VOTING',
    phaseEndsAt: null,
  },
  {
    phase: 'ROLE_ASSIGNMENT',
    phaseEndsAt: dbDeadline,
  },
])('rejects recovery for an invalid game state: %j', async (game) => {
  txMock.game.findUnique.mockResolvedValueOnce(game);

  await expect(
    service.extendDeadlineForRecovery(
      randomUUID(),
      dbDeadline.getTime(),
    ),
  ).rejects.toThrow('INVALID_GAME_STATE');

  expect(txMock.game.updateMany).not.toHaveBeenCalled();
});

it('rejects invalid recovery requests', async () => {
  await expect(
    service.extendDeadlineForRecovery(
      '',
      dbDeadline.getTime(),
    ),
  ).rejects.toThrow('INVALID_RECOVERY_REQUEST');

  await expect(
    service.extendDeadlineForRecovery(
      randomUUID(),
      NaN,
    ),
  ).rejects.toThrow('INVALID_RECOVERY_REQUEST');

  expect(prismaMock.$transaction).not.toHaveBeenCalled();
});

it('retries deadline recovery after a transaction conflict', async () => {
  const gameId = randomUUID();
  const recoveryTimeMs = dbDeadline.getTime() + 60_000;

  prismaMock.$transaction.mockRejectedValueOnce({
    code: 'P2034',
  });

  txMock.game.findUnique.mockResolvedValueOnce({
    phase: 'VOTING',
    phaseEndsAt: dbDeadline,
  });

  txMock.game.updateMany.mockResolvedValueOnce({
    count: 1,
  });

  await service.extendDeadlineForRecovery(
    gameId,
    recoveryTimeMs,
  );

  expect(prismaMock.$transaction).toHaveBeenCalledTimes(2);
  expect(txMock.game.updateMany).toHaveBeenCalledTimes(1);
  expect(eventsMock.publish).not.toHaveBeenCalled();
});

it('rejects recovery when the deadline update fails', async () => {
  const gameId = randomUUID();

  txMock.game.findUnique.mockResolvedValueOnce({
    phase: 'VOTING',
    phaseEndsAt: dbDeadline,
  });

  txMock.game.updateMany.mockResolvedValueOnce({
    count: 0,
  });

  await expect(
    service.extendDeadlineForRecovery(
      gameId,
      dbDeadline.getTime() + 60_000,
    ),
  ).rejects.toThrow('RECOVERY_STATE_CHANGED');

  expect(eventsMock.publish).not.toHaveBeenCalled();
});

});
