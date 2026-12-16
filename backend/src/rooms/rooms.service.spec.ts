import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GameEventsService } from '../game/game-events.service.js';
import { GameService } from '../game/game.service.js';
import type { GameFinalResult } from '../game/contracts/game-final-result.interface.js';
import { RoomsService } from '../rooms/rooms.service.js';
import { CreateRoomDto } from './dto/create-room.dto.js';
import { RoomEventsPublisher } from './events/room-events.publisher.js';
import type { RoomEvent } from './events/room-events.types.js';
import { hashInviteCode } from './invite-code.js';

// Shared setup: Prisma transaction mocks and module dependencies.
describe('RoomsService', () => {
  let roomsService: RoomsService;
  let findManyMock: ReturnType<typeof vi.fn>;
  let createMock: ReturnType<typeof vi.fn>;
  let findUniqueMock: ReturnType<typeof vi.fn>;
  let roomPlayerFindUniqueMock: ReturnType<typeof vi.fn>;
  let transactionMock: ReturnType<typeof vi.fn>;
  let queryRawMock: ReturnType<typeof vi.fn>;
  let roomPlayerFindFirstMock: ReturnType<typeof vi.fn>;
  let roomPlayerCountMock: ReturnType<typeof vi.fn>;
  let roomPlayerCreateMock: ReturnType<typeof vi.fn>;
  let txMock: {
    $queryRaw: ReturnType<typeof vi.fn>;
    room: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };

    roomPlayer: {
      findUnique: ReturnType<typeof vi.fn>;
      findFirst: ReturnType<typeof vi.fn>;
      count: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
    vote: {
      deleteMany: ReturnType<typeof vi.fn>;
    };
    clue: {
      deleteMany: ReturnType<typeof vi.fn>;
    };
    gameRound: {
      deleteMany: ReturnType<typeof vi.fn>;
    };
    gamePlayer: {
      deleteMany: ReturnType<typeof vi.fn>;
    };
    game: {
      findUnique: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
    };
  };
  let roomFindUniqueMock: ReturnType<typeof vi.fn>;
  let roomPlayerDeleteMock: ReturnType<typeof vi.fn>;
  let roomDeleteMock: ReturnType<typeof vi.fn>;
  let roomDeleteManyMock: ReturnType<typeof vi.fn>;
  let roomUpdateMock: ReturnType<typeof vi.fn>;
  let roomUpdateManyMock: ReturnType<typeof vi.fn>;
  let voteDeleteManyMock: ReturnType<typeof vi.fn>;
  let clueDeleteManyMock: ReturnType<typeof vi.fn>;
  let gameRoundDeleteManyMock: ReturnType<typeof vi.fn>;
  let gamePlayerDeleteManyMock: ReturnType<typeof vi.fn>;
  let gameDeleteManyMock: ReturnType<typeof vi.fn>;
  let txGameFindUniqueMock: ReturnType<typeof vi.fn>;
  let roomEventsPublisher: RoomEventsPublisher;
  let gameEventsService: GameEventsService;
  let gameStartMock: ReturnType<typeof vi.fn>;
  let gameLeaveMock: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    findManyMock = vi.fn();
    createMock = vi.fn();
    findUniqueMock = vi.fn();
    roomPlayerFindUniqueMock = vi.fn();
    queryRawMock = vi.fn();
    roomPlayerFindFirstMock = vi.fn();
    roomPlayerCountMock = vi.fn();
    roomPlayerCreateMock = vi.fn();
    roomFindUniqueMock = vi.fn();
    roomPlayerDeleteMock = vi.fn();
    roomDeleteMock = vi.fn();
    roomDeleteManyMock = vi.fn();
    roomUpdateMock = vi.fn();
    roomUpdateManyMock = vi.fn();
    voteDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
    clueDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
    gameRoundDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
    gamePlayerDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
    gameDeleteManyMock = vi.fn().mockResolvedValue({ count: 0 });
    txGameFindUniqueMock = vi.fn();
    gameStartMock = vi.fn().mockResolvedValue({
      gameId: '00000000-0000-4000-8000-000000000099',
      roomId: '00000000-0000-4000-8000-000000000001',
      phase: 'CLUE_SUBMISSION',
      roundNumber: 1,
      phaseEndsAt: '2026-11-22T19:00:00.000Z',
    });

    txMock = {
      $queryRaw: queryRawMock,
      room: {
        findUnique: roomFindUniqueMock,
        create: createMock,
        delete: roomDeleteMock,
        deleteMany: roomDeleteManyMock,
        update: roomUpdateMock,
      },

      roomPlayer: {
        findUnique: roomPlayerFindUniqueMock,
        findFirst: roomPlayerFindFirstMock,
        count: roomPlayerCountMock,
        create: roomPlayerCreateMock,
        delete: roomPlayerDeleteMock,
        deleteMany: vi.fn(),
      },
      vote: {
        deleteMany: voteDeleteManyMock,
      },
      clue: {
        deleteMany: clueDeleteManyMock,
      },
      gameRound: {
        deleteMany: gameRoundDeleteManyMock,
      },
      gamePlayer: {
        deleteMany: gamePlayerDeleteManyMock,
      },
      game: {
        findUnique: txGameFindUniqueMock,
        deleteMany: gameDeleteManyMock,
      },
    };
    gameLeaveMock = vi.fn().mockResolvedValue({});

    transactionMock = vi.fn(async (callback) => callback(txMock));

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        RoomsService,
        RoomEventsPublisher,
        GameEventsService,
        {
          provide: GameService,
          useValue: {
            startGame: gameStartMock,
            leaveGame: gameLeaveMock,
          },
        },
        {
          provide: PrismaService,
          useValue: {
            $transaction: transactionMock,

            room: {
              findMany: findManyMock,
              findUnique: findUniqueMock,
              create: createMock,
              updateMany: roomUpdateManyMock,
              deleteMany: roomDeleteManyMock,
            },

            roomPlayer: {
              findUnique: roomPlayerFindUniqueMock,
            },
          },
        },
      ],
    }).compile();

    roomsService = moduleRef.get<RoomsService>(RoomsService);
    roomEventsPublisher =
      moduleRef.get<RoomEventsPublisher>(RoomEventsPublisher);
    gameEventsService = moduleRef.get<GameEventsService>(GameEventsService);
  });
  // ---------------------------------------------------------------------------
  // 1. Module lifecycle and game-event subscription
  // ---------------------------------------------------------------------------
  describe('game events subscription', () => {
    const result: GameFinalResult = {
      gameId: '00000000-0000-4000-8000-000000000099',
      roomId: '550e8400-e29b-41d4-a716-446655440000',
      status: 'FINISHED',
      winner: 'DETECTIVES',
      reason: null,
      endedAt: '2026-12-08T12:00:00.000Z',
    };

    it('subscribes to game.ended and forwards the payload', async () => {
      const onGameEndedSpy = vi
        .spyOn(roomsService, 'onGameEnded')
        .mockResolvedValue();

      roomsService.onModuleInit();

      await gameEventsService.publish({
        name: 'game.ended',
        roomId: result.roomId,
        payload: result,
      });

      expect(onGameEndedSpy).toHaveBeenCalledOnce();
      expect(onGameEndedSpy).toHaveBeenCalledWith(result);

      roomsService.onModuleDestroy();
    });

    it('unsubscribes from game events on module destruction', async () => {
      const onGameEndedSpy = vi
        .spyOn(roomsService, 'onGameEnded')
        .mockResolvedValue();

      roomsService.onModuleInit();
      roomsService.onModuleDestroy();

      await gameEventsService.publish({
        name: 'game.ended',
        roomId: result.roomId,
        payload: result,
      });

      expect(onGameEndedSpy).not.toHaveBeenCalled();
    });
  });
  // ---------------------------------------------------------------------------
  // 2. Public room queries
  // ---------------------------------------------------------------------------
  describe('findAll', () => {
    it('should return public rooms', async () => {
      const publicRooms = [
        {
          id: 1,
          name: 'Room publique',
          host: {
            id: 10,
            displayName: 'Marouan',
            avatarId: 3,
            avatarUrl: null,
          },
          players: [{ userId: 1 }, { userId: 2 }],
          maxPlayers: 8,
          status: 'WAITING',
          isPrivate: false,
          createdAt: new Date('2026-10-24T10:00:00Z'),
        },
      ];

      findManyMock.mockResolvedValue(publicRooms);
      const result = await roomsService.findAll();
      expect(result[0].playersCount).toBe(2);
      expect(result[0]).not.toHaveProperty('players');
      expect(result[0]).not.toHaveProperty('inviteCode');
      expect(findManyMock).toHaveBeenCalledWith({
        where: {
          isPrivate: false,
          status: 'WAITING',
        },
        select: {
          id: true,
          name: true,
          host: {
            select: {
              id: true,
              displayName: true,
              avatarId: true,
              avatarUrl: true,
            },
          },
          players: {
            select: {
              userId: true,
            },
          },
          maxPlayers: true,
          status: true,
          isPrivate: true,
          createdAt: true,
        },
      });

      expect(result).toEqual([
        {
          id: 1,
          name: 'Room publique',
          host: {
            id: 10,
            displayName: 'Marouan',
            avatarId: 3,
            avatarUrl: null,
          },
          maxPlayers: 8,
          status: 'WAITING',
          isPrivate: false,
          createdAt: new Date('2026-10-24T10:00:00Z'),
          playersCount: 2,
        },
      ]);
      expect(findManyMock).toHaveBeenCalledTimes(1);
    });
    it('should return multiple public rooms', async () => {
      const publicRooms = [
        {
          id: 1,
          name: 'Room Alpha',
          host: {
            id: 10,
            displayName: 'Marouan',
            avatarId: 3,
            avatarUrl: null,
          },
          players: [{ userId: 1 }, { userId: 2 }],
          maxPlayers: 8,
          status: 'WAITING',
          isPrivate: false,
          createdAt: new Date('2026-10-24T10:00:00Z'),
        },
        {
          id: 2,
          name: 'Room Beta',
          host: {
            id: 20,
            displayName: 'Yassine',
            avatarId: 5,
            avatarUrl: null,
          },
          players: [{ userId: 3 }],
          maxPlayers: 5,
          status: 'WAITING',
          isPrivate: false,
          createdAt: new Date('2026-10-24T11:00:00Z'),
        },
      ];

      findManyMock.mockResolvedValue(publicRooms);

      const result = await roomsService.findAll();

      expect(result).toEqual([
        {
          id: 1,
          name: 'Room Alpha',
          host: {
            id: 10,
            displayName: 'Marouan',
            avatarId: 3,
            avatarUrl: null,
          },
          maxPlayers: 8,
          status: 'WAITING',
          isPrivate: false,
          createdAt: new Date('2026-10-24T10:00:00Z'),
          playersCount: 2,
        },
        {
          id: 2,
          name: 'Room Beta',
          host: {
            id: 20,
            displayName: 'Yassine',
            avatarId: 5,
            avatarUrl: null,
          },
          maxPlayers: 5,
          status: 'WAITING',
          isPrivate: false,
          createdAt: new Date('2026-10-24T11:00:00Z'),
          playersCount: 1,
        },
      ]);

      expect(result).toHaveLength(2);
    });
    it('should return an empty array when no public rooms exist', async () => {
      findManyMock.mockResolvedValue([]);
      const result = await roomsService.findAll();
      expect(result).toEqual([]);

      expect(result).toHaveLength(0);
    });
    it('should request only public rooms from Prisma', async () => {
      const publicRooms = [
        {
          id: 1,
          name: 'Room publique',
          isPrivate: false,
          players: [{ userId: 1 }],
          host: {
            id: 10,
            displayName: 'Marouan',
            avatarId: 3,
            avatarUrl: null,
          },
        },
      ];

      findManyMock.mockResolvedValue(publicRooms);

      await roomsService.findAll();

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { isPrivate: false, status: 'WAITING' },
        }),
      );
    });
    it('should never expose inviteCode in public room responses', async () => {
      const publicRooms = [
        {
          id: 'room-uuid-1',
          name: 'Room publique',
          host: {
            id: 10,
            displayName: 'Marouan',
            avatarId: 3,
            avatarUrl: null,
          },
          players: [{ userId: 1 }, { userId: 2 }],
          maxPlayers: 8,
          status: 'WAITING',
          isPrivate: false,
          createdAt: new Date('2026-10-24T10:00:00Z'),
        },
      ];

      findManyMock.mockResolvedValue(publicRooms);

      const result = await roomsService.findAll();

      expect(result[0]).toMatchObject({
        id: 'room-uuid-1',
        name: 'Room publique',
        playersCount: 2,
      });

      expect(result[0]).not.toHaveProperty('players');

      for (const room of result) {
        expect(room).not.toHaveProperty('inviteCode');
      }

      expect(findManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.not.objectContaining({
            inviteCode: true,
          }),
        }),
      );
    });
  });

  // ---------------------------------------------------------------------------
  // 3. Room creation
  // ---------------------------------------------------------------------------
  describe('createRoom', () => {
    it('should create a public room', async () => {
      const dto: CreateRoomDto = {
        name: 'Room publique',
        maxPlayers: 8,
        is_private: false,
      };

      const userId = 42;

      const createdRoom = {
        id: 1,
        name: 'Room publique',
        maxPlayers: 8,
        isPrivate: false,
        hostId: userId,
        status: 'WAITING',
        createdAt: new Date('2026-10-24T10:00:00Z'),
      };

      createMock.mockResolvedValue(createdRoom);

      const result = await roomsService.createRoom(dto, userId);
      expect(transactionMock).toHaveBeenCalledTimes(1);
      expect(createMock).toHaveBeenCalledTimes(1);
      expect(result).not.toHaveProperty('inviteCode');
      expect(createMock).toHaveBeenCalledWith({
        data: {
          name: 'Room publique',
          maxPlayers: 8,
          isPrivate: false,
          hostId: userId,
          inviteCode: null,
          players: {
            create: {
              userId,
            },
          },
        },
      });

      expect(result).toEqual({
        room: {
          id: 1,
          name: 'Room publique',
          maxPlayers: 8,
          isPrivate: false,
          hostId: userId,
          status: 'WAITING',
          createdAt: new Date('2026-10-24T10:00:00Z'),
        },
      });
    });
    it('should create a private room with an invitation code', async () => {
      const dto = {
        name: 'Room privée',
        maxPlayers: 4,
        is_private: true,
      };

      const userId = 42;

      const createdRoom = {
        id: 2,
        name: 'Room privée',
        maxPlayers: 4,
        isPrivate: true,
        hostId: userId,
        inviteCode: 'a'.repeat(64),
        status: 'WAITING',
        createdAt: new Date('2026-10-24T10:00:00Z'),
      };

      createMock.mockResolvedValue(createdRoom);
      const result = await roomsService.createRoom(dto, userId);

      expect(transactionMock).toHaveBeenCalledTimes(1);
      expect(createMock).toHaveBeenCalledTimes(1);
      expect(createMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: 'Room privée',
            maxPlayers: 4,
            isPrivate: true,
            hostId: userId,
            inviteCode: expect.stringMatching(/^[0-9a-f]{64}$/),
          }),
        }),
      );

      const prismaData = createMock.mock.calls[0][0].data;

      expect(prismaData.inviteCode).toBe(hashInviteCode(result.inviteCode!));

      expect(result.inviteCode).toEqual(expect.any(String));
      expect(result.inviteCode).toHaveLength(8);

      expect(result.room).not.toHaveProperty('inviteCode');
    });

    it('should throw an error when Prisma fails', async () => {
      const dto = {
        name: 'Room publique',
        maxPlayers: 8,
        is_private: false,
      };

      const userId = 42;
      const error = new Error('Database error');

      createMock.mockRejectedValue(error);

      await expect(roomsService.createRoom(dto, userId)).rejects.toThrow(
        'Database error',
      );

      expect(createMock).toHaveBeenCalled();
    });
    it('should throw ConflictException if user already belongs to an active room', async () => {
      roomPlayerFindUniqueMock.mockResolvedValue({
        room: { status: 'WAITING' },
      });

      const dto: CreateRoomDto = {
        name: 'Another Room',
        maxPlayers: 6,
        is_private: false,
      };

      await expect(roomsService.createRoom(dto, 42)).rejects.toBeInstanceOf(
        ConflictException,
      );

      expect(createMock).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Room details and private-room access control
  // ---------------------------------------------------------------------------
  describe('findOne', () => {
    const roomId = '550e8400-e29b-41d4-a716-446655440000';
    const userId = 42;

    const privateRoom = {
      id: roomId,
      name: 'Room privée',
      host: {
        id: 10,
        displayName: 'Marouan',
        avatarId: 3,
      },
      players: [
        {
          user: {
            id: 10,
            displayName: 'Marouan',
            avatarId: 3,
          },
        },
        {
          user: {
            id: 42,
            displayName: 'Yassine',
            avatarId: 5,
          },
        },
      ],
      maxPlayers: 4,
      status: 'WAITING',
      isPrivate: true,
      createdAt: new Date('2026-10-24T10:00:00Z'),
    };

    it('should throw NotFoundException when the room does not exist', async () => {
      findUniqueMock.mockResolvedValue(null);

      await expect(roomsService.findOne(roomId, userId)).rejects.toThrow(
        'Room not found',
      );

      expect(findUniqueMock).toHaveBeenCalledTimes(1);
      expect(roomPlayerFindUniqueMock).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException when the user is not a member of a private room', async () => {
      findUniqueMock.mockResolvedValue(privateRoom);
      roomPlayerFindUniqueMock.mockResolvedValue(null);

      await expect(roomsService.findOne(roomId, userId)).rejects.toThrow(
        'You are not a member of this private room',
      );

      expect(roomPlayerFindUniqueMock).toHaveBeenCalledWith({
        where: {
          roomId_userId: {
            roomId,
            userId,
          },
        },
      });
    });

    it('should return a private room to a member without exposing inviteCode', async () => {
      findUniqueMock.mockResolvedValue(privateRoom);
      roomPlayerFindUniqueMock.mockResolvedValue({
        roomId,
        userId,
      });

      const result = await roomsService.findOne(roomId, userId);

      expect(result.players).toEqual([
        { id: 10, displayName: 'Marouan', avatarId: 3 },
        { id: 42, displayName: 'Yassine', avatarId: 5 },
      ]);

      expect(result.playersCount).toBe(2);
      expect(result).not.toHaveProperty('inviteCode');
      expect(result).not.toHaveProperty('players.user');
    });
  });
  // ---------------------------------------------------------------------------
  // 5. Public room membership
  // ---------------------------------------------------------------------------
  describe('joinRoom', () => {
    const roomId = '550e8400-e29b-41d4-a716-446655440000';
    const userId = 42;

    const room = {
      id: roomId,
      name: 'Room Alpha',
      maxPlayers: 8,
      status: 'WAITING',
      isPrivate: false,
    };

    const updatedRoom = {
      ...room,
      players: [
        {
          user: {
            id: 10,
            username: 'player1',
            displayName: 'Player 1',
            avatarId: 3,
          },
        },
        {
          user: {
            id: userId,
            username: 'player2',
            displayName: 'Player 2',
            avatarId: 5,
          },
        },
      ],
    };

    it('should allow a user to join a public waiting room', async () => {
      queryRawMock.mockResolvedValue([{ id: roomId }]);

      txMock.room.findUnique
        .mockResolvedValueOnce(room)
        .mockResolvedValueOnce(updatedRoom);

      roomPlayerFindUniqueMock.mockResolvedValue(null);

      roomPlayerFindFirstMock.mockResolvedValue(null);

      roomPlayerCountMock.mockResolvedValue(1);

      roomPlayerCreateMock.mockResolvedValue({
        roomId,
        userId,
      });

      const publishJoinedSpy = vi.spyOn(
        roomEventsPublisher,
        'publishPlayerJoined',
      );

      const result = await roomsService.joinRoom(roomId, userId);

      expect(result).toEqual(updatedRoom);

      expect(publishJoinedSpy).toHaveBeenCalledTimes(1);

      expect(publishJoinedSpy).toHaveBeenCalledWith({
        roomId,
        player: {
          id: userId,
          username: 'player2',
          displayName: 'Player 2',
          avatarId: 5,
        },
      });

      expect(transactionMock).toHaveBeenCalledTimes(1);

      expect(queryRawMock).toHaveBeenCalledTimes(1);

      expect(roomPlayerCreateMock).toHaveBeenCalledWith({
        data: {
          roomId,
          userId,
        },
      });

      expect(roomPlayerCountMock).toHaveBeenCalledWith({
        where: { roomId },
      });
    });
    it('should throw NotFoundException when the room does not exist', async () => {
      queryRawMock.mockResolvedValue([]);
      await expect(
        roomsService.joinRoom('00000000-0000-4000-8000-000000000001', 2),
      ).rejects.toThrow(NotFoundException);
    });
    it('should throw NotFoundException when joining a private room by ID', async () => {
      queryRawMock.mockResolvedValue([
        { id: '00000000-0000-4000-8000-000000000001' },
      ]);

      txMock.room.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Private Room',
        hostId: 1,
        maxPlayers: 8,
        status: 'WAITING',
        isPrivate: true,
      });

      await expect(
        roomsService.joinRoom('00000000-0000-4000-8000-000000000001', 2),
      ).rejects.toThrow(NotFoundException);
    });
    it('should throw ConflictException when the room is already in game', async () => {
      queryRawMock.mockResolvedValue([
        { id: '00000000-0000-4000-8000-000000000001' },
      ]);

      txMock.room.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Game Room',
        hostId: 1,
        maxPlayers: 8,
        status: 'IN_GAME',
        isPrivate: false,
      });

      await expect(
        roomsService.joinRoom('00000000-0000-4000-8000-000000000001', 2),
      ).rejects.toThrow(ConflictException);
    });
    it('should throw ConflictException when the user is already a member of this room', async () => {
      queryRawMock.mockResolvedValue([
        { id: '00000000-0000-4000-8000-000000000001' },
      ]);

      txMock.room.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Public Room',
        hostId: 1,
        maxPlayers: 8,
        status: 'WAITING',
        isPrivate: false,
      });

      roomPlayerFindUniqueMock.mockResolvedValue({
        roomId: '00000000-0000-4000-8000-000000000001',
        userId: 2,
      });

      await expect(
        roomsService.joinRoom('00000000-0000-4000-8000-000000000001', 2),
      ).rejects.toThrow(ConflictException);

      expect(roomPlayerCountMock).not.toHaveBeenCalled();
      expect(roomPlayerCreateMock).not.toHaveBeenCalled();
    });
    it('should throw ConflictException when the user belongs to another room', async () => {
      queryRawMock.mockResolvedValue([
        { id: '00000000-0000-4000-8000-000000000001' },
      ]);

      txMock.room.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Public Room',
        hostId: 1,
        maxPlayers: 8,
        status: 'WAITING',
        isPrivate: false,
      });

      roomPlayerFindUniqueMock
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          roomId: '00000000-0000-4000-8000-000000000002',
          userId: 2,
          room: {
            status: 'WAITING',
            game: null,
          },
        });

      await expect(
        roomsService.joinRoom('00000000-0000-4000-8000-000000000001', 2),
      ).rejects.toThrow(ConflictException);

      expect(roomPlayerCreateMock).not.toHaveBeenCalled();
    });
    it('should throw ConflictException when the room is full', async () => {
      queryRawMock.mockResolvedValue([
        { id: '00000000-0000-4000-8000-000000000001' },
      ]);

      txMock.room.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Public Room',
        hostId: 1,
        maxPlayers: 3,
        status: 'WAITING',
        isPrivate: false,
      });

      roomPlayerFindUniqueMock.mockResolvedValue(null);
      roomPlayerFindFirstMock.mockResolvedValue(null);
      roomPlayerCountMock.mockResolvedValue(3);

      await expect(
        roomsService.joinRoom('00000000-0000-4000-8000-000000000001', 2),
      ).rejects.toThrow(ConflictException);

      expect(roomPlayerCreateMock).not.toHaveBeenCalled();
    });
    it('should throw ConflictException when Prisma returns P2002 for userId', async () => {
      queryRawMock.mockResolvedValue([
        { id: '00000000-0000-4000-8000-000000000001' },
      ]);

      txMock.room.findUnique.mockResolvedValue({
        id: '00000000-0000-4000-8000-000000000001',
        name: 'Public Room',
        hostId: 1,
        maxPlayers: 8,
        status: 'WAITING',
        isPrivate: false,
      });

      roomPlayerFindUniqueMock.mockResolvedValue(null);
      roomPlayerFindFirstMock.mockResolvedValue(null);
      roomPlayerCountMock.mockResolvedValue(2);

      const prismaError = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed',
        {
          code: 'P2002',
          clientVersion: '7.10.0',
          meta: { target: ['userId'] },
        },
      );

      roomPlayerCreateMock.mockRejectedValue(prismaError);

      await expect(
        roomsService.joinRoom('00000000-0000-4000-8000-000000000001', 2),
      ).rejects.toThrow(ConflictException);
    });
    it('should throw ConflictException when Prisma returns P2034', async () => {
      const prismaError = new Prisma.PrismaClientKnownRequestError(
        'Transaction failed due to a write conflict or deadlock',
        {
          code: 'P2034',
          clientVersion: '7.10.0',
        },
      );

      transactionMock.mockRejectedValue(prismaError);

      await expect(
        roomsService.joinRoom('00000000-0000-4000-8000-000000000001', 2),
      ).rejects.toThrow(ConflictException);
    });
    it('should throw ServiceUnavailableException when Prisma returns P2024', async () => {
      const prismaError = new Prisma.PrismaClientKnownRequestError(
        'Timed out fetching a new connection from the connection pool',
        {
          code: 'P2024',
          clientVersion: '7.10.0',
        },
      );

      transactionMock.mockRejectedValue(prismaError);

      await expect(
        roomsService.joinRoom('00000000-0000-4000-8000-000000000001', 2),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });

  // ---------------------------------------------------------------------------
  // 6. Private room membership through invitation codes
  // ---------------------------------------------------------------------------
  describe('joinByInviteCode', () => {
    const inviteCode = 'ABCD2345';
    const hashedCode = hashInviteCode(inviteCode);
    const userId = 42;
    const roomId = '550e8400-e29b-41d4-a716-446655440000';

    const privateRoom = {
      id: roomId,
      name: 'Private Room',
      hostId: 1,
      maxPlayers: 8,
      status: 'WAITING',
      isPrivate: true,
      inviteCode: hashedCode,
    };

    const updatedRoom = {
      ...privateRoom,
      players: [
        {
          userId,
          roomId,
          user: {
            id: userId,
            username: 'testuser',
            displayName: 'Test User',
            avatarId: 5,
            avatarUrl: null,
          },
        },
      ],
    };

    beforeEach(() => {
      vi.clearAllMocks();

      txMock.$queryRaw.mockResolvedValue([{ id: roomId }]);

      txMock.room.findUnique
        .mockResolvedValueOnce(privateRoom)
        .mockResolvedValueOnce(updatedRoom);

      txMock.roomPlayer.findUnique.mockResolvedValue(null);
      txMock.roomPlayer.findFirst.mockResolvedValue(null);
      txMock.roomPlayer.count.mockResolvedValue(1);

      txMock.roomPlayer.create.mockResolvedValue({
        roomId,
        userId,
      });
    });

    // 1. Success
    it('should join a private room successfully using a valid invite code', async () => {
      const publishJoinedSpy = vi.spyOn(
        roomEventsPublisher,
        'publishPlayerJoined',
      );
      const result = await roomsService.joinByInviteCode(
        { inviteCode },
        userId,
      );

      expect(result).toEqual(updatedRoom);

      expect(publishJoinedSpy).toHaveBeenCalledTimes(1);

      expect(publishJoinedSpy).toHaveBeenCalledWith({
        roomId,
        player: {
          id: userId,
          username: 'testuser',
          displayName: 'Test User',
          avatarId: 5,
          avatarUrl: null,
        },
      });

      expect(txMock.$queryRaw).toHaveBeenCalledTimes(1);

      expect(txMock.roomPlayer.create).toHaveBeenCalledWith({
        data: {
          roomId,
          userId,
        },
      });

      expect(transactionMock).toHaveBeenCalledTimes(1);
    });

    it('should publish the custom avatar URL when joining with an invite code', async () => {
      const publishJoinedSpy = vi.spyOn(
        roomEventsPublisher,
        'publishPlayerJoined',
      );

      const roomWithCustomAvatar = {
        ...updatedRoom,
        players: updatedRoom.players.map((player) => ({
          ...player,
          user: {
            ...player.user,
            avatarUrl: 'avatar.png',
          },
        })),
      };

      txMock.room.findUnique
        .mockReset()
        .mockResolvedValueOnce(privateRoom)
        .mockResolvedValueOnce(roomWithCustomAvatar);

      await roomsService.joinByInviteCode({ inviteCode }, userId);

      expect(publishJoinedSpy).toHaveBeenCalledTimes(1);
      expect(publishJoinedSpy).toHaveBeenCalledWith({
        roomId,
        player: {
          id: userId,
          username: 'testuser',
          displayName: 'Test User',
          avatarId: 5,
          avatarUrl: 'avatar.png',
        },
      });
    });

    // 2. Invalid invite code
    it('should throw NotFoundException when invite code does not exist', async () => {
      txMock.$queryRaw.mockResolvedValue([]);

      await expect(
        roomsService.joinByInviteCode({ inviteCode }, userId),
      ).rejects.toThrow(NotFoundException);

      expect(txMock.room.findUnique).not.toHaveBeenCalled();
      expect(txMock.roomPlayer.create).not.toHaveBeenCalled();
    });

    // 3. Room is public
    it('should throw NotFoundException when the room is not private', async () => {
      txMock.room.findUnique.mockReset();
      txMock.room.findUnique.mockResolvedValue({
        ...privateRoom,
        isPrivate: false,
      });

      await expect(
        roomsService.joinByInviteCode({ inviteCode }, userId),
      ).rejects.toThrow(NotFoundException);

      expect(txMock.roomPlayer.create).not.toHaveBeenCalled();
    });

    // 4. Room is already in game
    it('should throw ConflictException when room status is IN_GAME', async () => {
      txMock.room.findUnique.mockReset();
      txMock.room.findUnique.mockResolvedValue({
        ...privateRoom,
        status: 'IN_GAME',
      });

      await expect(
        roomsService.joinByInviteCode({ inviteCode }, userId),
      ).rejects.toThrow(ConflictException);

      expect(txMock.roomPlayer.create).not.toHaveBeenCalled();
    });

    // 5. User already belongs to this room
    it('should throw ConflictException when user is already a member of this room', async () => {
      txMock.roomPlayer.findUnique.mockResolvedValue({
        roomId,
        userId,
      });

      await expect(
        roomsService.joinByInviteCode({ inviteCode }, userId),
      ).rejects.toThrow(ConflictException);

      expect(txMock.roomPlayer.findFirst).not.toHaveBeenCalled();
      expect(txMock.roomPlayer.create).not.toHaveBeenCalled();
    });

    // 6. User belongs to another room
    it('should throw ConflictException when user already belongs to another room', async () => {
      txMock.roomPlayer.findUnique
        .mockReset()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          roomId: 'another-room-id',
          userId,
          room: {
            status: 'WAITING',
            game: null,
          },
        });

      await expect(
        roomsService.joinByInviteCode({ inviteCode }, userId),
      ).rejects.toThrow(ConflictException);

      expect(txMock.roomPlayer.create).not.toHaveBeenCalled();
    });

    // 7. Room is full
    it('should throw ConflictException when room is full', async () => {
      txMock.roomPlayer.count.mockResolvedValue(8);

      await expect(
        roomsService.joinByInviteCode({ inviteCode }, userId),
      ).rejects.toThrow(ConflictException);

      expect(txMock.roomPlayer.create).not.toHaveBeenCalled();
    });

    // 8. Prisma P2002
    it('should throw ConflictException when Prisma returns P2002', async () => {
      txMock.roomPlayer.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '7.10.0',
          meta: {
            target: ['userId'],
          },
        }),
      );

      await expect(
        roomsService.joinByInviteCode({ inviteCode }, userId),
      ).rejects.toThrow(ConflictException);
    });

    // 9. Prisma P2034
    it('should throw ConflictException when Prisma returns P2034', async () => {
      txMock.roomPlayer.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Transaction conflict', {
          code: 'P2034',
          clientVersion: '7.10.0',
        }),
      );

      await expect(
        roomsService.joinByInviteCode({ inviteCode }, userId),
      ).rejects.toThrow(ConflictException);
    });

    // 10. Prisma P2024
    it('should throw ServiceUnavailableException when Prisma returns P2024', async () => {
      txMock.roomPlayer.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Connection pool timeout', {
          code: 'P2024',
          clientVersion: '7.10.0',
        }),
      );

      await expect(
        roomsService.joinByInviteCode({ inviteCode }, userId),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });

  // ---------------------------------------------------------------------------
  // 7. Game start workflow
  // ---------------------------------------------------------------------------
  describe('startRoom', () => {
    const roomId = '00000000-0000-4000-8000-000000000001';
    const hostId = 1;

    const startedRoom = {
      id: roomId,
      name: 'Room Alpha',
      host: {
        id: 1,
        displayName: 'Host',
        avatarId: 3,
      },
      maxPlayers: 8,
      status: 'IN_GAME',
      isPrivate: false,
      createdAt: new Date('2026-01-01T10:00:00.000Z'),
      players: [
        {
          user: { id: 1, displayName: 'Host', avatarId: 3 },
        },
        {
          user: { id: 2, displayName: 'Player 2', avatarId: 5 },
        },
        {
          user: { id: 3, displayName: 'Player 3', avatarId: null },
        },
      ],
    };

    beforeEach(() => {
      queryRawMock.mockResolvedValue([{ id: roomId }]);
      roomFindUniqueMock.mockResolvedValue({
        id: roomId,
        hostId,
        status: 'WAITING',
      });
      roomPlayerCountMock.mockResolvedValue(3);
      roomUpdateMock.mockResolvedValue(startedRoom);
    });

    it('should start a room when the host has at least 3 players', async () => {
      const result = await roomsService.startRoom(roomId, hostId);

      expect(queryRawMock).toHaveBeenCalledTimes(1);
      expect(roomFindUniqueMock).toHaveBeenCalledWith({
        where: { id: roomId },
        select: {
          id: true,
          hostId: true,
          status: true,
          maxPlayers: true,
        },
      });
      expect(roomPlayerCountMock).toHaveBeenCalledWith({
        where: { roomId },
      });
      expect(roomUpdateMock).toHaveBeenCalledWith({
        where: { id: roomId },
        data: { status: 'IN_GAME' },
        select: {
          id: true,
          name: true,
          host: {
            select: {
              id: true,
              displayName: true,
              avatarId: true,
              avatarUrl: true,
            },
          },
          players: {
            select: {
              user: {
                select: {
                  id: true,
                  displayName: true,
                  avatarId: true,
                  avatarUrl: true,
                },
              },
            },
            orderBy: {
              joinedAt: 'asc',
            },
          },
          maxPlayers: true,
          status: true,
          isPrivate: true,
          createdAt: true,
        },
      });

      expect(result).toEqual({
        id: roomId,
        name: 'Room Alpha',
        host: {
          id: 1,
          displayName: 'Host',
          avatarId: 3,
        },
        maxPlayers: 8,
        status: 'IN_GAME',
        isPrivate: false,
        createdAt: new Date('2026-01-01T10:00:00.000Z'),
        players: [
          { id: 1, displayName: 'Host', avatarId: 3 },
          { id: 2, displayName: 'Player 2', avatarId: 5 },
          { id: 3, displayName: 'Player 3', avatarId: null },
        ],
        playersCount: 3,
        game: {
          gameId: '00000000-0000-4000-8000-000000000099',
          roomId: '00000000-0000-4000-8000-000000000001',
          phase: 'CLUE_SUBMISSION',
          roundNumber: 1,
          phaseEndsAt: '2026-11-22T19:00:00.000Z',
        },
      });
    });

    it('should reject when the room does not exist', async () => {
      queryRawMock.mockResolvedValue([]);

      await expect(roomsService.startRoom(roomId, hostId)).rejects.toThrow(
        NotFoundException,
      );

      expect(roomUpdateMock).not.toHaveBeenCalled();
    });

    it('should reject when the user is not the host', async () => {
      await expect(roomsService.startRoom(roomId, 2)).rejects.toThrow(
        ForbiddenException,
      );

      expect(roomUpdateMock).not.toHaveBeenCalled();
    });

    it('should reject when the room is not WAITING', async () => {
      roomFindUniqueMock.mockResolvedValue({
        id: roomId,
        hostId,
        status: 'IN_GAME',
      });

      await expect(roomsService.startRoom(roomId, hostId)).rejects.toThrow(
        ConflictException,
      );

      expect(roomPlayerCountMock).not.toHaveBeenCalled();
      expect(roomUpdateMock).not.toHaveBeenCalled();
    });

    it('should reject when there are fewer than 3 players', async () => {
      roomPlayerCountMock.mockResolvedValue(2);

      await expect(roomsService.startRoom(roomId, hostId)).rejects.toThrow(
        ConflictException,
      );

      expect(roomUpdateMock).not.toHaveBeenCalled();
    });

    it('publishes room.game_started after a successful start', async () => {
      const receivedEvents: RoomEvent[] = [];

      const subscription = roomEventsPublisher.events$.subscribe((event) =>
        receivedEvents.push(event),
      );

      try {
        await roomsService.startRoom(roomId, hostId);

        expect(receivedEvents).toEqual([
          {
            event: 'room.game_started',
            payload: {
              roomId,
              gameId: '00000000-0000-4000-8000-000000000099',
              phase: 'CLUE_SUBMISSION',
              roundNumber: 1,
              phaseEndsAt: '2026-11-22T19:00:00.000Z',
            },
          },
        ]);
      } finally {
        subscription.unsubscribe();
      }
    });
  });
  // ---------------------------------------------------------------------------
  // 8. Room departure, host transfer, and cleanup
  // ---------------------------------------------------------------------------
  describe('leaveRoom', () => {
    const roomId = '550e8400-e29b-41d4-a716-446655440000';
    const hostId = 10;
    const playerId = 20;

    const updatedRoom = {
      id: roomId,
      name: 'Room Alpha',
      hostId,
      maxPlayers: 8,
      status: 'WAITING',
      players: [
        {
          user: { id: hostId, displayName: 'Host' },
        },
      ],
    };

    beforeEach(() => {
      vi.clearAllMocks();
      findUniqueMock.mockResolvedValue({
        id: roomId,
        status: 'WAITING',
        game: null,
      });

      queryRawMock.mockResolvedValue([{ id: roomId }]);

      roomPlayerFindUniqueMock.mockResolvedValue({
        roomId,
        userId: playerId,
      });

      roomFindUniqueMock
        .mockResolvedValueOnce({
          id: roomId,
          hostId,
        })
        .mockResolvedValueOnce(updatedRoom);

      roomPlayerDeleteMock.mockResolvedValue({});
      roomPlayerCountMock.mockResolvedValue(1);
      roomDeleteMock.mockResolvedValue({});
      roomUpdateMock.mockResolvedValue({});
    });

    it('should allow a normal player to leave a room', async () => {
      roomPlayerCountMock.mockResolvedValue(2);

      const publishLeftSpy = vi.spyOn(roomEventsPublisher, 'publishPlayerLeft');
      const publishHostChangedSpy = vi.spyOn(
        roomEventsPublisher,
        'publishHostChanged',
      );

      const result = await roomsService.leaveRoom(roomId, playerId);

      expect(publishLeftSpy).toHaveBeenCalledTimes(1);

      expect(publishLeftSpy).toHaveBeenCalledWith({
        roomId,
        playerId,
      });

      expect(publishHostChangedSpy).not.toHaveBeenCalled();
      expect(result).toEqual({
        roomDeleted: false,
        room: updatedRoom,
      });

      expect(transactionMock).toHaveBeenCalledTimes(1);
      expect(queryRawMock).toHaveBeenCalledTimes(1);

      expect(roomPlayerDeleteMock).toHaveBeenCalledWith({
        where: {
          roomId_userId: { roomId, userId: playerId },
        },
      });

      expect(roomUpdateMock).not.toHaveBeenCalled();
      expect(roomDeleteMock).not.toHaveBeenCalled();
    });

    it('should transfer host ownership to the oldest remaining player', async () => {
      const emittedEvents: RoomEvent[] = [];

      const subscription = roomEventsPublisher.events$.subscribe((event) =>
        emittedEvents.push(event),
      );
      const nextHostId = 30;

      roomFindUniqueMock
        .mockReset()
        .mockResolvedValueOnce({
          id: roomId,
          hostId: playerId,
        })
        .mockResolvedValueOnce({
          ...updatedRoom,
          hostId: nextHostId,
        });

      roomPlayerCountMock.mockResolvedValue(2);

      roomPlayerFindFirstMock.mockResolvedValue({
        userId: nextHostId,
      });

      const result = await roomsService.leaveRoom(roomId, playerId);
      expect(emittedEvents).toEqual([
        {
          event: 'room.player_left',
          payload: { roomId, playerId },
        },
        {
          event: 'room.host_changed',
          payload: {
            roomId,
            previousHostId: playerId,
            newHostId: nextHostId,
          },
        },
      ]);
      subscription.unsubscribe();
      expect(result.roomDeleted).toBe(false);

      expect(roomPlayerFindFirstMock).toHaveBeenCalledWith({
        where: { roomId },
        orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }],
        select: { userId: true },
      });

      expect(roomUpdateMock).toHaveBeenCalledWith({
        where: { id: roomId },
        data: { hostId: nextHostId },
      });
    });

    it('should delete the room when the last player leaves', async () => {
      roomPlayerCountMock.mockResolvedValue(0);
      const publishLeftSpy = vi.spyOn(roomEventsPublisher, 'publishPlayerLeft');
      const publishHostChangedSpy = vi.spyOn(
        roomEventsPublisher,
        'publishHostChanged',
      );

      const result = await roomsService.leaveRoom(roomId, playerId);
      expect(publishLeftSpy).toHaveBeenCalledWith({
        roomId,
        playerId,
      });

      expect(publishLeftSpy).toHaveBeenCalledTimes(1);

      expect(publishHostChangedSpy).not.toHaveBeenCalled();
      expect(result).toEqual({
        roomDeleted: true,
      });

      expect(roomDeleteMock).toHaveBeenCalledWith({
        where: { id: roomId },
      });

      expect(roomUpdateMock).not.toHaveBeenCalled();
      expect(roomFindUniqueMock).toHaveBeenCalledTimes(1);
    });

    it('should throw NotFoundException when the room does not exist', async () => {
      queryRawMock.mockResolvedValue([]);

      await expect(roomsService.leaveRoom(roomId, playerId)).rejects.toThrow(
        NotFoundException,
      );

      expect(roomPlayerDeleteMock).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when the user is not a member', async () => {
      roomPlayerFindUniqueMock.mockResolvedValue(null);

      await expect(roomsService.leaveRoom(roomId, playerId)).rejects.toThrow(
        NotFoundException,
      );

      expect(roomPlayerDeleteMock).not.toHaveBeenCalled();
      expect(roomFindUniqueMock).not.toHaveBeenCalled();
    });

    it('should throw an error if host transfer has no remaining player', async () => {
      roomFindUniqueMock.mockReset().mockResolvedValueOnce({
        id: roomId,
        hostId: playerId,
      });

      roomPlayerCountMock.mockResolvedValue(1);
      roomPlayerFindFirstMock.mockResolvedValue(null);

      await expect(roomsService.leaveRoom(roomId, playerId)).rejects.toThrow(
        'Host transfer failed: no remaining player found',
      );

      expect(roomUpdateMock).not.toHaveBeenCalled();
    });

    it('should notify GameService before removing a player from an IN_GAME room', async () => {
      const gameId = 'game-123';

      findUniqueMock.mockResolvedValueOnce({
        id: roomId,
        status: 'IN_GAME',
        game: { id: gameId },
      });

      const callOrder: string[] = [];

      gameLeaveMock.mockImplementation(async () => {
        callOrder.push('leaveGame');
        return {};
      });

      transactionMock.mockImplementationOnce(async (callback) => {
        callOrder.push('transaction');
        return callback(txMock);
      });

      const publishLeftSpy = vi.spyOn(roomEventsPublisher, 'publishPlayerLeft');

      await roomsService.leaveRoom(roomId, playerId);

      expect(gameLeaveMock).toHaveBeenCalledWith(gameId, playerId);
      expect(callOrder).toEqual(['leaveGame', 'transaction']);
      expect(publishLeftSpy).toHaveBeenCalledWith({
        roomId,
        playerId,
      });
    });

    it('should not remove room membership when GameService rejects the departure', async () => {
      const gameId = 'game-123';
      const gameError = new Error('Game departure failed');

      findUniqueMock.mockResolvedValueOnce({
        id: roomId,
        status: 'IN_GAME',
        game: { id: gameId },
      });

      gameLeaveMock.mockRejectedValueOnce(gameError);

      await expect(roomsService.leaveRoom(roomId, playerId)).rejects.toThrow(
        'Game departure failed',
      );

      expect(gameLeaveMock).toHaveBeenCalledWith(gameId, playerId);
      expect(transactionMock).not.toHaveBeenCalled();
      expect(roomPlayerDeleteMock).not.toHaveBeenCalled();
    });

    it('should reject a non-member before notifying the game service', async () => {
      findUniqueMock.mockResolvedValueOnce({
        id: roomId,
        status: 'IN_GAME',
        game: { id: 'game-id' },
      });

      roomPlayerFindUniqueMock.mockResolvedValueOnce(null);

      await expect(roomsService.leaveRoom(roomId, playerId)).rejects.toThrow(
        NotFoundException,
      );

      expect(gameLeaveMock).not.toHaveBeenCalled();
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('should throw ConflictException when Prisma returns P2034', async () => {
      const prismaError = new Prisma.PrismaClientKnownRequestError(
        'Transaction failed due to a write conflict or deadlock',
        {
          code: 'P2034',
          clientVersion: '7.10.0',
        },
      );

      const publishLeftSpy = vi.spyOn(roomEventsPublisher, 'publishPlayerLeft');
      transactionMock.mockRejectedValue(prismaError);

      await expect(roomsService.leaveRoom(roomId, playerId)).rejects.toThrow(
        ConflictException,
      );

      expect(publishLeftSpy).not.toHaveBeenCalled();
    });

    it('should throw ServiceUnavailableException when Prisma returns P2024', async () => {
      const prismaError = new Prisma.PrismaClientKnownRequestError(
        'Timed out fetching a new connection from the connection pool',
        {
          code: 'P2024',
          clientVersion: '7.10.0',
        },
      );

      transactionMock.mockRejectedValue(prismaError);

      await expect(roomsService.leaveRoom(roomId, playerId)).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('should delete an empty WAITING room that has no Game', async () => {
      roomPlayerCountMock.mockResolvedValue(0);
      roomFindUniqueMock.mockReset().mockResolvedValueOnce({
        id: roomId,
        hostId,
        status: 'WAITING',
        game: null,
      });

      const result = await roomsService.leaveRoom(roomId, playerId);

      expect(result).toEqual({ roomDeleted: true });
      expect(roomDeleteMock).toHaveBeenCalledWith({
        where: { id: roomId },
      });
      expect(voteDeleteManyMock).not.toHaveBeenCalled();
      expect(gameDeleteManyMock).not.toHaveBeenCalled();
    });

    it('should delete FINISHED game data in foreign-key order and Game before Room', async () => {
      const gameId = 'game-finished-1';
      const deletionOrder: string[] = [];

      findUniqueMock.mockResolvedValue({
        id: roomId,
        status: 'FINISHED',
        game: { id: gameId },
      });

      roomFindUniqueMock.mockReset().mockResolvedValueOnce({
        id: roomId,
        hostId,
        status: 'FINISHED',
        game: { id: gameId, phase: 'FINISHED' },
      });

      roomPlayerCountMock.mockResolvedValue(0);

      voteDeleteManyMock.mockImplementation(async () => {
        deletionOrder.push('vote');
        return { count: 2 };
      });
      clueDeleteManyMock.mockImplementation(async () => {
        deletionOrder.push('clue');
        return { count: 2 };
      });
      gameRoundDeleteManyMock.mockImplementation(async () => {
        deletionOrder.push('gameRound');
        return { count: 1 };
      });
      gamePlayerDeleteManyMock.mockImplementation(async () => {
        deletionOrder.push('gamePlayer');
        return { count: 3 };
      });
      gameDeleteManyMock.mockImplementation(async () => {
        deletionOrder.push('game');
        return { count: 1 };
      });
      roomDeleteMock.mockImplementation(async () => {
        deletionOrder.push('room');
        return {};
      });

      const gameDeletedSpy = vi.spyOn(gameEventsService, 'publish');
      const result = await roomsService.leaveRoom(roomId, playerId);

      expect(gameDeletedSpy).toHaveBeenCalledWith({
        name: 'game.deleted',
        roomId,
        payload: { gameId },
      });
      expect(result).toEqual({ roomDeleted: true });
      expect(deletionOrder).toEqual([
        'vote',
        'clue',
        'gameRound',
        'gamePlayer',
        'game',
        'room',
      ]);
      expect(voteDeleteManyMock).toHaveBeenCalledWith({
        where: { round: { gameId } },
      });
      expect(clueDeleteManyMock).toHaveBeenCalledWith({
        where: { round: { gameId } },
      });
      expect(gameRoundDeleteManyMock).toHaveBeenCalledWith({
        where: { gameId },
      });
      expect(gamePlayerDeleteManyMock).toHaveBeenCalledWith({
        where: { gameId },
      });
      expect(gameDeleteManyMock).toHaveBeenCalledWith({
        where: { id: gameId },
      });
      expect(roomDeleteMock).toHaveBeenCalledWith({
        where: { id: roomId },
      });
      expect(deletionOrder.indexOf('game')).toBeLessThan(
        deletionOrder.indexOf('room'),
      );
    });

    it('should roll back finished-game cleanup when a child deletion fails', async () => {
      const gameId = 'game-finished-2';

      findUniqueMock.mockResolvedValue({
        id: roomId,
        status: 'FINISHED',
        game: { id: gameId },
      });

      roomFindUniqueMock.mockReset().mockResolvedValueOnce({
        id: roomId,
        hostId,
        status: 'FINISHED',
        game: { id: gameId, phase: 'FINISHED' },
      });

      roomPlayerCountMock.mockResolvedValue(0);
      clueDeleteManyMock.mockRejectedValueOnce(
        new Error('clue deletion failed'),
      );

      await expect(roomsService.leaveRoom(roomId, playerId)).rejects.toThrow(
        'clue deletion failed',
      );

      expect(voteDeleteManyMock).toHaveBeenCalledTimes(1);
      expect(gameRoundDeleteManyMock).not.toHaveBeenCalled();
      expect(gamePlayerDeleteManyMock).not.toHaveBeenCalled();
      expect(gameDeleteManyMock).not.toHaveBeenCalled();
      expect(roomDeleteMock).not.toHaveBeenCalled();
    });

    it('should not delete an IN_GAME room or its Game when a player leaves', async () => {
      const gameId = 'game-active';

      findUniqueMock.mockResolvedValue({
        id: roomId,
        status: 'IN_GAME',
        game: { id: gameId },
      });

      roomFindUniqueMock
        .mockReset()
        .mockResolvedValueOnce({
          id: roomId,
          hostId,
          status: 'IN_GAME',
          game: { id: gameId, phase: 'CLUE_SUBMISSION' },
        })
        .mockResolvedValueOnce(updatedRoom);

      roomPlayerCountMock.mockResolvedValue(2);

      await roomsService.leaveRoom(roomId, playerId);

      expect(gameLeaveMock).toHaveBeenCalledWith(gameId, playerId);
      expect(roomDeleteMock).not.toHaveBeenCalled();
      expect(gameDeleteManyMock).not.toHaveBeenCalled();
      expect(gamePlayerDeleteManyMock).not.toHaveBeenCalled();
    });

    it('should preserve a WAITING room when players remain', async () => {
      roomPlayerCountMock.mockResolvedValue(2);

      const result = await roomsService.leaveRoom(roomId, playerId);

      expect(result.roomDeleted).toBe(false);
      expect(roomDeleteMock).not.toHaveBeenCalled();
      expect(gameDeleteManyMock).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // 9. Game completion and terminal cleanup
  // ---------------------------------------------------------------------------
  describe('onGameEnded', () => {
    const roomId = '550e8400-e29b-41d4-a716-446655440000';
    const gameId = '00000000-0000-4000-8000-000000000099';

    const result: GameFinalResult = {
      gameId,
      roomId,
      status: 'FINISHED',
      winner: 'DETECTIVES',
      reason: null,
      endedAt: '2026-12-08T12:00:00.000Z',
    };

    const technicalResult: GameFinalResult = {
      ...result,
      status: 'TERMINATED',
      winner: null,
      reason: 'INTERNAL_ERROR',
    };

    it.each([result, technicalResult])(
      'publishes room.finished and cleans up the terminal game and room: $status',
      async (finalResult) => {
        roomUpdateManyMock.mockResolvedValue({ count: 1 });
        roomPlayerCountMock.mockResolvedValue(0);
        queryRawMock.mockResolvedValue([{ id: roomId }]);
        gameDeleteManyMock.mockResolvedValue({ count: 1 });

        roomFindUniqueMock.mockResolvedValue({ status: 'FINISHED' });

        txGameFindUniqueMock.mockResolvedValue({
          id: gameId,
          phase: finalResult.status,
          roomId,
        });

        roomDeleteManyMock.mockResolvedValue({ count: 1 });

        const publishSpy = vi.spyOn(roomEventsPublisher, 'publishRoomFinished');
        const gameDeletedSpy = vi.spyOn(gameEventsService, 'publish');
        await roomsService.onGameEnded(finalResult);

        expect(gameDeletedSpy).toHaveBeenCalledWith({
          name: 'game.deleted',
          roomId,
          payload: { gameId },
        });
        expect(roomUpdateManyMock).toHaveBeenCalledWith({
          where: {
            id: roomId,
            status: 'IN_GAME',
          },
          data: {
            status: 'FINISHED',
          },
        });

        expect(publishSpy).toHaveBeenCalledWith({
          roomId,
          gameId,
          status: finalResult.status,
          winner: finalResult.winner,
          reason: finalResult.reason,
          endedAt: finalResult.endedAt,
        });

        expect(voteDeleteManyMock).toHaveBeenCalledWith({
          where: { round: { gameId } },
        });

        expect(clueDeleteManyMock).toHaveBeenCalledWith({
          where: { round: { gameId } },
        });

        expect(gameRoundDeleteManyMock).toHaveBeenCalledWith({
          where: { gameId },
        });

        expect(gamePlayerDeleteManyMock).toHaveBeenCalledWith({
          where: { gameId },
        });

        expect(gameDeleteManyMock).toHaveBeenCalledWith({
          where: { id: gameId },
        });

        expect(roomDeleteManyMock).toHaveBeenCalledWith({
          where: {
            id: roomId,
            status: 'FINISHED',
          },
        });
      },
    );
    it('does not publish game.deleted when no Game was deleted', async () => {
      roomUpdateManyMock.mockResolvedValue({ count: 1 });
      roomPlayerCountMock.mockResolvedValue(0);
      queryRawMock.mockResolvedValue([{ id: roomId }]);

      roomFindUniqueMock.mockResolvedValue({ status: 'FINISHED' });

      txGameFindUniqueMock.mockResolvedValue({
        id: gameId,
        phase: 'FINISHED',
        roomId,
      });

      roomDeleteManyMock.mockResolvedValue({ count: 1 });
      gameDeleteManyMock.mockResolvedValue({ count: 0 });

      const gameDeletedSpy = vi.spyOn(gameEventsService, 'publish');

      await roomsService.onGameEnded(result);

      expect(gameDeletedSpy).not.toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'game.deleted',
        }),
      );
    });

    it.each([result, technicalResult])(
      'preserves the terminal game while room players remain: $status',
      async (finalResult) => {
        roomUpdateManyMock.mockResolvedValue({ count: 1 });
        queryRawMock.mockResolvedValue([{ id: roomId }]);
        roomFindUniqueMock.mockResolvedValue({ status: 'FINISHED' });

        txGameFindUniqueMock.mockResolvedValue({
          id: gameId,
          phase: finalResult.status,
          roomId,
        });

        roomPlayerCountMock.mockResolvedValue(2);

        await roomsService.onGameEnded(finalResult);

        expect(roomPlayerCountMock).toHaveBeenCalledWith({
          where: { roomId },
        });

        expect(voteDeleteManyMock).not.toHaveBeenCalled();
        expect(clueDeleteManyMock).not.toHaveBeenCalled();
        expect(gameRoundDeleteManyMock).not.toHaveBeenCalled();
        expect(gamePlayerDeleteManyMock).not.toHaveBeenCalled();
        expect(gameDeleteManyMock).not.toHaveBeenCalled();
        expect(roomDeleteManyMock).not.toHaveBeenCalled();
      },
    );

    it('does not publish room.finished twice for duplicate notifications', async () => {
      roomUpdateManyMock.mockResolvedValue({ count: 0 });

      const publishSpy = vi.spyOn(roomEventsPublisher, 'publishRoomFinished');
      queryRawMock.mockResolvedValue([{ id: roomId }]);
      await roomsService.onGameEnded(result);

      expect(publishSpy).not.toHaveBeenCalled();
      expect(queryRawMock).toHaveBeenCalledTimes(1);
      expect(gameDeleteManyMock).not.toHaveBeenCalled();
      expect(roomDeleteManyMock).not.toHaveBeenCalled();
    });

    it('does not clean up a game that is not terminal', async () => {
      roomUpdateManyMock.mockResolvedValue({ count: 1 });
      queryRawMock.mockResolvedValue([{ id: roomId }]);

      roomFindUniqueMock.mockResolvedValue({ status: 'FINISHED' });

      txGameFindUniqueMock.mockResolvedValue({
        id: gameId,
        phase: 'CLUE_SUBMISSION',
        roomId,
      });

      await roomsService.onGameEnded(result);

      expect(gamePlayerDeleteManyMock).not.toHaveBeenCalled();
      expect(gameDeleteManyMock).not.toHaveBeenCalled();
      expect(roomDeleteManyMock).not.toHaveBeenCalled();
    });

    it('does not clean up when the room is not FINISHED', async () => {
      roomUpdateManyMock.mockResolvedValue({ count: 1 });
      queryRawMock.mockResolvedValue([{ id: roomId }]);

      roomFindUniqueMock.mockResolvedValue({ status: 'IN_GAME' });

      await roomsService.onGameEnded(result);

      expect(txGameFindUniqueMock).not.toHaveBeenCalled();
      expect(gameDeleteManyMock).not.toHaveBeenCalled();
      expect(roomDeleteManyMock).not.toHaveBeenCalled();
    });

    it('does not clean up when the game belongs to another room', async () => {
      roomUpdateManyMock.mockResolvedValue({ count: 1 });
      queryRawMock.mockResolvedValue([{ id: roomId }]);

      roomFindUniqueMock.mockResolvedValue({ status: 'FINISHED' });

      txGameFindUniqueMock.mockResolvedValue({
        id: gameId,
        phase: 'FINISHED',
        roomId: 'another-room-id',
      });

      await roomsService.onGameEnded(result);

      expect(gameDeleteManyMock).not.toHaveBeenCalled();
      expect(roomDeleteManyMock).not.toHaveBeenCalled();
    });

    it('does nothing when the room no longer exists', async () => {
      roomUpdateManyMock.mockResolvedValue({ count: 1 });
      queryRawMock.mockResolvedValue([]);

      await roomsService.onGameEnded(result);

      expect(txGameFindUniqueMock).not.toHaveBeenCalled();
      expect(gameDeleteManyMock).not.toHaveBeenCalled();
      expect(roomDeleteManyMock).not.toHaveBeenCalled();
    });

    it('does not process a non-terminal game result', async () => {
      const nonTerminalResult = {
        ...result,
        status: 'IN_PROGRESS',
      } as unknown as GameFinalResult;

      await roomsService.onGameEnded(nonTerminalResult);

      expect(roomUpdateManyMock).not.toHaveBeenCalled();
      expect(queryRawMock).not.toHaveBeenCalled();
      expect(gameDeleteManyMock).not.toHaveBeenCalled();
      expect(roomDeleteManyMock).not.toHaveBeenCalled();
    });
  });

  describe('findWaitingRoomMemberships', () => {
    it('returns all player memberships from waiting rooms', async () => {
      findManyMock.mockResolvedValue([
        {
          id: 'room-1',
          players: [{ userId: 10 }, { userId: 20 }],
        },
        {
          id: 'room-2',
          players: [{ userId: 30 }],
        },
      ]);

      const result = await roomsService.findWaitingRoomMemberships();

      expect(findManyMock).toHaveBeenCalledWith({
        where: {
          status: 'WAITING',
        },
        select: {
          id: true,
          players: {
            select: {
              userId: true,
            },
          },
        },
      });

      expect(result).toEqual([
        { roomId: 'room-1', userId: 10 },
        { roomId: 'room-1', userId: 20 },
        { roomId: 'room-2', userId: 30 },
      ]);
    });

    it('returns an empty array when there are no waiting rooms', async () => {
      findManyMock.mockResolvedValue([]);

      await expect(roomsService.findWaitingRoomMemberships()).resolves.toEqual(
        [],
      );
    });
  });

  describe('removeDisconnectedPlayerFromWaitingRoom', () => {
    const roomId = '550e8400-e29b-41d4-a716-446655440000';
    const hostId = 10;
    const playerId = 20;

    beforeEach(() => {
      queryRawMock.mockResolvedValue([{ id: roomId }]);

      roomFindUniqueMock.mockResolvedValue({
        id: roomId,
        hostId,
        status: 'WAITING',
        game: null,
      });

      roomPlayerFindUniqueMock.mockResolvedValue({
        userId: playerId,
      });

      roomPlayerCountMock.mockResolvedValue(1);
    });

    it('removes a disconnected player from a waiting room', async () => {
      const publishSpy = vi.spyOn(roomEventsPublisher, 'publishPlayerLeft');

      await roomsService.removeDisconnectedPlayerFromWaitingRoom(
        roomId,
        playerId,
      );

      expect(queryRawMock).toHaveBeenCalledTimes(1);

      expect(roomPlayerDeleteMock).toHaveBeenCalledWith({
        where: {
          roomId_userId: { roomId, userId: playerId },
        },
      });

      expect(publishSpy).toHaveBeenCalledWith({
        roomId,
        playerId,
      });
    });

    it('does nothing if the room does not exist', async () => {
      queryRawMock.mockResolvedValue([]);

      await roomsService.removeDisconnectedPlayerFromWaitingRoom(
        roomId,
        playerId,
      );

      expect(roomPlayerDeleteMock).not.toHaveBeenCalled();
    });

    it('does nothing if the room is in game', async () => {
      roomFindUniqueMock.mockResolvedValue({
        id: roomId,
        hostId,
        status: 'IN_GAME',
        game: null,
      });

      await roomsService.removeDisconnectedPlayerFromWaitingRoom(
        roomId,
        playerId,
      );

      expect(roomPlayerDeleteMock).not.toHaveBeenCalled();
    });

    it('does nothing if a game already exists', async () => {
      roomFindUniqueMock.mockResolvedValue({
        id: roomId,
        hostId,
        status: 'WAITING',
        game: { id: 'game-id' },
      });

      await roomsService.removeDisconnectedPlayerFromWaitingRoom(
        roomId,
        playerId,
      );

      expect(roomPlayerDeleteMock).not.toHaveBeenCalled();
    });

    it('does nothing if the player is no longer a member', async () => {
      roomPlayerFindUniqueMock.mockResolvedValue(null);

      await roomsService.removeDisconnectedPlayerFromWaitingRoom(
        roomId,
        playerId,
      );

      expect(roomPlayerDeleteMock).not.toHaveBeenCalled();
    });

    it('deletes the room when its last player disconnects', async () => {
      roomPlayerCountMock.mockResolvedValue(0);

      await roomsService.removeDisconnectedPlayerFromWaitingRoom(
        roomId,
        hostId,
      );

      expect(roomDeleteManyMock).toHaveBeenCalledWith({
        where: {
          id: roomId,
          status: 'WAITING',
        },
      });
    });

    it('transfers host to the earliest remaining player', async () => {
      roomPlayerCountMock.mockResolvedValue(2);
      roomPlayerFindFirstMock.mockResolvedValue({
        userId: 30,
      });

      const publishHostSpy = vi.spyOn(
        roomEventsPublisher,
        'publishHostChanged',
      );

      await roomsService.removeDisconnectedPlayerFromWaitingRoom(
        roomId,
        hostId,
      );

      expect(roomPlayerFindFirstMock).toHaveBeenCalledWith({
        where: { roomId },
        orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }],
        select: { userId: true },
      });

      expect(roomUpdateMock).toHaveBeenCalledWith({
        where: { id: roomId },
        data: { hostId: 30 },
      });

      expect(publishHostSpy).toHaveBeenCalledWith({
        roomId,
        previousHostId: hostId,
        newHostId: 30,
      });
    });
  });
});
