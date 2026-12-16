// ============================================================================
// NestJS
// ============================================================================
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';

// ============================================================================
// Prisma
// ============================================================================
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

// ============================================================================
// M1 - Game module
// ============================================================================
import { GameEventsService } from '../game/game-events.service.js';
import { GameService } from '../game/game.service.js';
import type { GameEvent } from '../game/contracts/game-event.type.js';
import type { GameFinalResult } from '../game/contracts/game-final-result.interface.js';

// ============================================================================
// M4 - Rooms module
// ============================================================================
import { CreateRoomDto } from './dto/create-room.dto.js';
import { JoinRoomByCodeDto } from './dto/join-room.dto.js';
import { RoomEventsPublisher } from './events/room-events.publisher.js';
import { generateInviteCode, hashInviteCode } from './invite-code.js';

// ============================================================================
// Local types
// ============================================================================
type GameGraphTransaction = Pick<
  PrismaService,
  'vote' | 'clue' | 'gameRound' | 'gamePlayer' | 'game'
>;

@Injectable()
export class RoomsService implements OnModuleInit, OnModuleDestroy {
  // --------------------------------------------------------------------------
  // Dependencies and internal state
  // --------------------------------------------------------------------------
  private readonly logger = new Logger(RoomsService.name);
  private unsubscribeGameEvents?: () => void;

  constructor(
    private readonly prisma: PrismaService,
    private readonly roomEventPublisher: RoomEventsPublisher,
    private readonly gameService: GameService,
    private readonly gameEventsService: GameEventsService,
  ) {}

  // ===========================================================================
  // 1. MODULE LIFECYCLE AND GAME EVENTS
  // ===========================================================================

  onModuleInit(): void {
    this.unsubscribeGameEvents = this.gameEventsService.subscribe(
      async (event: GameEvent) => {
        if (event.name === 'game.ended') {
          await this.onGameEnded(event.payload);
        }
      },
    );
  }

  onModuleDestroy(): void {
    this.unsubscribeGameEvents?.();
  }

  async onGameEnded(result: GameFinalResult): Promise<void> {
    if (!this.isTerminalGamePhase(result.status)) {
      return;
    }

    await this.handleGameEnded(result);

    await this.cleanupTerminalGameAndRoom(result.gameId, result.roomId);
  }

  // ===========================================================================
  // 2. ROOM CREATION AND QUERIES
  // ===========================================================================

  async createRoom(dto: CreateRoomDto, userId: number) {
    let code: string | undefined;
    let hash: string | undefined;

    if (dto.is_private === true) {
      code = generateInviteCode();
      hash = hashInviteCode(code);
    }

    let previousRoomId: string | undefined;

    try {
      const room = await this.prisma.$transaction(
        async (tx) => {
          const member = await tx.roomPlayer.findUnique({
            where: { userId },
            select: {
              roomId: true,
              room: {
                select: {
                  status: true,
                },
              },
            },
          });

          if (member) {
            if (
              member.room.status === 'WAITING' ||
              member.room.status === 'IN_GAME'
            ) {
              throw new ConflictException(
                'You are already a member of an active room',
              );
            }

            // The previous room is terminal. Remove only this user's
            // membership; terminal room cleanup happens after commit.
            await tx.roomPlayer.deleteMany({
              where: {
                userId,
                roomId: member.roomId,
              },
            });

            previousRoomId = member.roomId;
          }

          return tx.room.create({
            data: {
              name: dto.name,
              maxPlayers: dto.maxPlayers,
              isPrivate: dto.is_private,
              hostId: userId,
              inviteCode: hash ?? null,
              players: {
                create: { userId },
              },
            },
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        },
      );

      // Cleanup is best-effort: a cleanup failure must not make the client
      // believe that room creation failed after the transaction committed.
      if (previousRoomId) {
        try {
          const previousRoom = await this.prisma.room.findUnique({
            where: { id: previousRoomId },
            select: { game: { select: { id: true } } },
          });

          if (previousRoom?.game) {
            await this.cleanupTerminalGameAndRoom(
              previousRoom.game.id,
              previousRoomId,
            );
          } else {
            // A terminal room without a Game may also be empty now.
            await this.prisma.room.deleteMany({
              where: {
                id: previousRoomId,
                status: 'FINISHED',
                players: { none: {} },
              },
            });
          }
        } catch (cleanupError: unknown) {
          this.logger.warn(
            `Could not clean up previous room ${previousRoomId}: ${
              cleanupError instanceof Error
                ? cleanupError.message
                : String(cleanupError)
            }`,
          );
        }
      }

      const { inviteCode: _hash, ...roomWithoutHash } = room;

      if (code !== undefined) {
        return {
          room: roomWithoutHash,
          inviteCode: code,
        };
      }

      return { room: roomWithoutHash };
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException(
            'You are already a member of a room or the room conflicts with an existing record',
          );
        }

        if (error.code === 'P2034') {
          throw new ConflictException(
            'Concurrent room modification. Please retry.',
          );
        }

        if (error.code === 'P2024') {
          throw new ServiceUnavailableException(
            'Database temporarily unavailable',
          );
        }
      }

      throw error;
    }
  }

  async findAll() {
    const rooms = await this.prisma.room.findMany({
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

    return rooms
      .filter(({ players, maxPlayers }) => {
        return players.length < maxPlayers;
      })
      .map(({ players, ...room }) => ({
        ...room,
        playersCount: players.length,
      }));
  }

  async findOne(id: string, userId: number) {
    const room = await this.prisma.room.findUnique({
      where: { id },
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
          orderBy: { joinedAt: 'asc' },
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
        },
        game: {
          select: {
            id: true,
          },
        },
        maxPlayers: true,
        status: true,
        isPrivate: true,
        createdAt: true,
      },
    });

    if (!room) {
      throw new NotFoundException('Room not found');
    }

    if (room.isPrivate) {
      const membership = await this.prisma.roomPlayer.findUnique({
        where: {
          roomId_userId: {
            roomId: id,
            userId,
          },
        },
      });

      if (!membership) {
        throw new ForbiddenException(
          'You are not a member of this private room',
        );
      }
    }

    const players = room.players.map(({ user }) => user);

    const { game, ...roomData } = room;

    return {
      ...roomData,
      players,
      playersCount: players.length,
      ...(room.status === 'IN_GAME' && game ? { gameId: game.id } : {}),
    };
  }

  // ===========================================================================
  // 3. ROOM MEMBERSHIP
  // ===========================================================================

  async joinRoom(roomId: string, userId: number) {
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const lockedRoom = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`;

        if (lockedRoom.length === 0) {
          throw new NotFoundException('Room not found');
        }

        const room = await tx.room.findUnique({
          where: { id: roomId },
        });

        if (!room) {
          throw new NotFoundException('Room not found');
        }

        if (room.isPrivate) {
          throw new NotFoundException('Room not found');
        }

        if (room.status !== 'WAITING') {
          throw new ConflictException('Room is not accepting players');
        }

        return this.addPlayerToRoom(tx, roomId, userId, room.maxPlayers);
      });

      await this.cleanupPreviousRoom(result.previousRoomId);

      const updateRoom = result.room;

      if (updateRoom) {
        const joinedPlayer = updateRoom.players.find(
          ({ user }) => user.id === userId,
        );

        if (joinedPlayer) {
          this.roomEventPublisher.publishPlayerJoined({
            roomId,
            player: joinedPlayer.user,
          });
        }
      }

      return updateRoom;
    } catch (error: unknown) {
      this.rethrowJoinRoomError(error);
    }
  }

  async joinByInviteCode(dtoCode: JoinRoomByCodeDto, userId: number) {
    try {
      const hash = hashInviteCode(dtoCode.inviteCode);

      const result = await this.prisma.$transaction(async (tx) => {
        const lockedRooms = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM rooms WHERE "inviteCode" = ${hash} FOR UPDATE`;

        if (lockedRooms.length === 0) {
          throw new NotFoundException('Room not found');
        }

        const room = await tx.room.findUnique({
          where: {
            id: lockedRooms[0].id,
          },
        });

        if (!room) {
          throw new NotFoundException('Room not found');
        }

        if (!room.isPrivate) {
          throw new NotFoundException('Room not found');
        }

        if (room.status !== 'WAITING') {
          throw new ConflictException('Room is not accepting players');
        }

        return this.addPlayerToRoom(tx, room.id, userId, room.maxPlayers);
      });

      await this.cleanupPreviousRoom(result.previousRoomId);

      const updateRoom = result.room;

      if (updateRoom) {
        const joinedPlayer = updateRoom.players.find(
          ({ user }) => user.id === userId,
        );

        if (joinedPlayer) {
          this.roomEventPublisher.publishPlayerJoined({
            roomId: updateRoom.id,
            player: joinedPlayer.user,
          });
        }
      }

      return updateRoom;
    } catch (error: unknown) {
      this.rethrowJoinRoomError(error);
    }
  }

  async leaveRoom(roomId: string, userId: number) {
    try {
      // 1. Récupérer l'état de la room et sa partie éventuelle
      const initialRoom = await this.prisma.room.findUnique({
        where: { id: roomId },
        select: {
          id: true,
          status: true,
          game: {
            select: { id: true },
          },
        },
      });

      if (!initialRoom) {
        throw new NotFoundException('Room not found');
      }

      // 2. Si une partie est en cours, signaler le départ à M1
      if (initialRoom.status === 'IN_GAME') {
        if (!initialRoom.game) {
          throw new ConflictException('Game is starting. Please retry.');
        }

        const membership = await this.prisma.roomPlayer.findUnique({
          where: {
            roomId_userId: { roomId, userId },
          },
        });

        if (!membership) {
          throw new NotFoundException('Player is not a member of this room');
        }

        try {
          await this.gameService.leaveGame(initialRoom.game.id, userId);
        } catch (error: unknown) {
          // La partie a éventuellement terminé entre-temps.
          const currentRoom = await this.prisma.room.findUnique({
            where: { id: roomId },
            select: {
              status: true,
              game: {
                select: {
                  phase: true,
                },
              },
            },
          });

          if (!currentRoom) {
            this.roomEventPublisher.publishPlayerLeft({
              roomId,
              playerId: userId,
            });

            return { roomDeleted: true as const };
          }

          if (
            currentRoom.status !== 'FINISHED' ||
            !currentRoom.game ||
            !this.isTerminalGamePhase(currentRoom.game.phase)
          ) {
            throw error;
          }
        }
      }

      // 3. Supprimer le membre de la room et gérer le host
      const result = await this.prisma.$transaction(async (tx) => {
        const lockedRoom = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE
      `;

        if (lockedRoom.length === 0) {
          if (initialRoom.status === 'WAITING') {
            throw new NotFoundException('Room not found');
          }

          return {
            roomDeleted: true as const,
            previousHostId: userId,
            newHostId: null,
          };
        }

        const existingMembership = await tx.roomPlayer.findUnique({
          where: {
            roomId_userId: { roomId, userId },
          },
        });

        if (!existingMembership) {
          throw new NotFoundException('Player is not a member of this room');
        }

        const room = await tx.room.findUnique({
          where: { id: roomId },
          select: {
            id: true,
            hostId: true,
            status: true,
            game: {
              select: {
                id: true,
                phase: true,
              },
            },
          },
        });

        if (!room) {
          throw new NotFoundException('Room not found');
        }

        const previousHostId = room.hostId;
        let newHostId: number | null = null;

        await tx.roomPlayer.delete({
          where: {
            roomId_userId: { roomId, userId },
          },
        });

        const playersCount = await tx.roomPlayer.count({
          where: { roomId },
        });

        // Empty WAITING rooms have no Game. Empty terminal games are deleted
        // with their Room in one transaction. Active games are never deleted.
        if (playersCount === 0) {
          if (!room.game) {
            await tx.room.delete({
              where: { id: roomId },
            });

            return {
              roomDeleted: true as const,
              previousHostId,
              newHostId: null,
            };
          }

          if (this.isTerminalGamePhase(room.game.phase)) {
            const gameWasDeleted = await this.deleteTerminalGameGraph(
              tx,
              room.game.id,
            );

            await tx.room.delete({
              where: { id: roomId },
            });

            return {
              roomDeleted: true as const,
              previousHostId,
              newHostId: null,
              deletedGameId: gameWasDeleted ? room.game.id : null,
            };
          }
        }

        // Transférer le rôle du host si nécessaire.
        if (room.hostId === userId && playersCount > 0) {
          const nextHost = await tx.roomPlayer.findFirst({
            where: { roomId },
            orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }],
            select: { userId: true },
          });

          if (!nextHost) {
            throw new Error('Host transfer failed: no remaining player found');
          }

          await tx.room.update({
            where: { id: roomId },
            data: { hostId: nextHost.userId },
          });

          newHostId = nextHost.userId;
        }

        const updatedRoom = await tx.room.findUnique({
          where: { id: roomId },
          include: {
            players: {
              include: {
                user: {
                  select: {
                    id: true,
                    displayName: true,
                  },
                },
              },
              orderBy: { joinedAt: 'asc' },
            },
          },
        });

        return {
          roomDeleted: false as const,
          room: updatedRoom,
          previousHostId,
          newHostId,
        };
      });

      if ('deletedGameId' in result && result.deletedGameId) {
        await this.gameEventsService.publish({
          name: 'game.deleted',
          roomId,
          payload: {
            gameId: result.deletedGameId,
          },
        });
      }

      // 4. Publier les événements M4
      this.roomEventPublisher.publishPlayerLeft({
        roomId,
        playerId: userId,
      });

      if (
        result.newHostId !== null &&
        result.newHostId !== result.previousHostId
      ) {
        this.roomEventPublisher.publishHostChanged({
          roomId,
          previousHostId: result.previousHostId,
          newHostId: result.newHostId,
        });
      }

      if (result.roomDeleted) {
        return { roomDeleted: true as const };
      }

      return {
        roomDeleted: false as const,
        room: result.room,
      };
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        switch (error.code) {
          case 'P2034':
            throw new ConflictException(
              'Concurrent room modification, please retry',
            );
          case 'P2024':
            throw new ServiceUnavailableException(
              'Database temporarily unavailable',
            );
          default:
            throw error;
        }
      }

      if (error instanceof Prisma.PrismaClientInitializationError) {
        if (error.errorCode === 'P1001' || error.errorCode === 'P1002') {
          throw new ServiceUnavailableException(
            'Database temporarily unavailable',
          );
        }

        throw error;
      }

      throw error;
    }
  }

  async findWaitingRoomMemberships(): Promise<
    Array<{ roomId: string; userId: number }>
  > {
    const rooms = await this.prisma.room.findMany({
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

    return rooms.flatMap((room) =>
      room.players.map((player) => ({
        roomId: room.id,
        userId: player.userId,
      })),
    );
  }

  async removeDisconnectedPlayerFromWaitingRoom(
    roomId: string,
    userId: number,
  ): Promise<void> {
    const result = await this.prisma.$transaction(async (tx) => {
      const lockedRoom = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE
      `;

      if (lockedRoom.length === 0) return null;

      const room = await tx.room.findUnique({
        where: { id: roomId },
        select: {
          id: true,
          hostId: true,
          status: true,
          game: { select: { id: true } },
        },
      });

      // Do not interfere with a game that started during the grace period.
      if (!room || room.status !== 'WAITING' || room.game) return null;

      const membership = await tx.roomPlayer.findUnique({
        where: { roomId_userId: { roomId, userId } },
        select: { userId: true },
      });

      if (!membership) return null;

      await tx.roomPlayer.delete({
        where: { roomId_userId: { roomId, userId } },
      });

      const remainingPlayers = await tx.roomPlayer.count({
        where: { roomId },
      });

      if (remainingPlayers === 0) {
        await tx.room.deleteMany({
          where: { id: roomId, status: 'WAITING' },
        });

        return {
          roomDeleted: true as const,
          previousHostId: room.hostId,
          newHostId: null,
        };
      }

      let newHostId: number | null = null;
      if (room.hostId === userId) {
        const nextHost = await tx.roomPlayer.findFirst({
          where: { roomId },
          orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }],
          select: { userId: true },
        });

        if (!nextHost) {
          throw new Error('Host transfer failed: no remaining player found');
        }

        await tx.room.update({
          where: { id: roomId },
          data: { hostId: nextHost.userId },
        });
        newHostId = nextHost.userId;
      }

      return {
        roomDeleted: false as const,
        previousHostId: room.hostId,
        newHostId,
      };
    });

    if (!result) return;

    this.roomEventPublisher.publishPlayerLeft({ roomId, playerId: userId });

    if (result.newHostId !== null) {
      this.roomEventPublisher.publishHostChanged({
        roomId,
        previousHostId: result.previousHostId,
        newHostId: result.newHostId,
      });
    }
  }

  async verifyPlayerMembership(roomId: string, userId: number): Promise<void> {
    const membership = await this.prisma.roomPlayer.findUnique({
      where: {
        roomId_userId: {
          roomId,
          userId,
        },
      },
    });

    if (!membership) {
      throw new ForbiddenException('You are not a member of this room');
    }
  }

  // ===========================================================================
  // 4. GAME OPERATIONS
  // ===========================================================================

  async startRoom(roomId: string, userId: number) {
    try {
      // 1. Validate the room and reserve it for starting.
      const reservedRoom = await this.prisma.$transaction(async (tx) => {
        const lockedRoom = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE
      `;

        if (lockedRoom.length === 0) {
          throw new NotFoundException('Room not found');
        }

        const room = await tx.room.findUnique({
          where: { id: roomId },
          select: {
            id: true,
            hostId: true,
            status: true,
            maxPlayers: true,
          },
        });

        if (!room) {
          throw new NotFoundException('Room not found');
        }

        if (room.hostId !== userId) {
          throw new ForbiddenException('Only the room host can start the game');
        }

        if (room.status !== 'WAITING') {
          throw new ConflictException('Room is not in WAITING status');
        }

        const playersCount = await tx.roomPlayer.count({
          where: { roomId },
        });

        if (playersCount < 3) {
          throw new ConflictException(
            'At least 3 players are required to start the game',
          );
        }

        if (playersCount > 8) {
          throw new ConflictException('A maximum of 8 players is allowed');
        }

        const startedRoom = await tx.room.update({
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

        const players = startedRoom.players.map(({ user }) => user);

        return {
          ...startedRoom,
          players,
          playersCount: players.length,
        };
      });

      // 2. Start the actual game through M1, outside the room transaction.
      const participantIds = reservedRoom.players.map((player) => player.id);

      let game;

      try {
        game = await this.gameService.startGame({
          roomId,
          participantIds,
        });
      } catch (error) {
        // 3. Check whether M1 created the game despite the error.
        const existingGame = await this.prisma.game.findUnique({
          where: { roomId },
          select: { id: true },
        });

        // Only restore WAITING if no game was created.
        if (!existingGame) {
          await this.prisma.room.updateMany({
            where: {
              id: roomId,
              status: 'IN_GAME',
            },
            data: {
              status: 'WAITING',
            },
          });
        }

        throw error;
      }

      // 4. Notify connected lobby players that the game started.
      this.roomEventPublisher.publishGameStarted({
        roomId,
        gameId: game.gameId,
        phase: game.phase,
        roundNumber: game.roundNumber,
        phaseEndsAt: game.phaseEndsAt,
      });

      // 5. Return room information and the host.
      return {
        ...reservedRoom,
        game,
      };
    } catch (error: unknown) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        switch (error.code) {
          case 'P2002':
            throw new ConflictException('Game already exists for this room');

          case 'P2034':
            throw new ConflictException(
              'Concurrent room modification. Please retry.',
            );

          case 'P2024':
            throw new ServiceUnavailableException(
              'Database temporarily unavailable',
            );

          default:
            throw error;
        }
      }

      if (error instanceof Prisma.PrismaClientInitializationError) {
        if (error.errorCode === 'P1001' || error.errorCode === 'P1002') {
          throw new ServiceUnavailableException(
            'Database temporarily unavailable',
          );
        }
        throw error;
      }

      throw error;
    }
  }

  // ===========================================================================
  // 5. PRIVATE HELPERS
  // ===========================================================================

  private rethrowJoinRoomError(error: unknown): never {
    if (error instanceof HttpException) {
      throw error;
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      switch (error.code) {
        case 'P2002':
          throw new ConflictException('User already belongs to an active room');

        case 'P2003':
          throw error;

        case 'P2025':
          throw error;

        case 'P2034':
          throw new ConflictException(
            'Concurrent operation detected. Please retry.',
          );

        case 'P2024':
          throw new ServiceUnavailableException(
            'Database temporarily unavailable',
          );

        default:
          throw error;
      }
    }

    if (error instanceof Prisma.PrismaClientInitializationError) {
      if (error.errorCode === 'P1001' || error.errorCode === 'P1002') {
        throw new ServiceUnavailableException(
          'Database temporarily unavailable',
        );
      }

      throw error;
    }

    throw error;
  }

  private async addPlayerToRoom(
    tx: Prisma.TransactionClient,
    roomId: string,
    userId: number,
    maxPlayers: number,
  ) {
    const existingMembership = await tx.roomPlayer.findUnique({
      where: {
        roomId_userId: { roomId, userId },
      },
    });

    if (existingMembership) {
      throw new ConflictException('You are already a member of this room');
    }

    const userMembership = await tx.roomPlayer.findUnique({
      where: { userId },
      select: {
        roomId: true,
        room: {
          select: {
            status: true,
            game: {
              select: {
                id: true,
                phase: true,
              },
            },
          },
        },
      },
    });

    let previousRoomId: string | undefined;

    if (userMembership) {
      const { roomId: oldRoomId, room: oldRoom } = userMembership;

      const isTerminalRoom =
        oldRoom.status === 'FINISHED' &&
        (!oldRoom.game || this.isTerminalGamePhase(oldRoom.game.phase));

      if (!isTerminalRoom) {
        throw new ConflictException(
          'You already belong to another active room',
        );
      }

      await tx.roomPlayer.delete({
        where: { userId },
      });

      previousRoomId = oldRoomId;
    }

    const playersCount = await tx.roomPlayer.count({
      where: { roomId },
    });

    if (playersCount >= maxPlayers) {
      throw new ConflictException('Room is full');
    }

    await tx.roomPlayer.create({
      data: { userId, roomId },
    });

    const joinedRoom = await tx.room.findUnique({
      where: { id: roomId },
      include: {
        players: {
          orderBy: { joinedAt: 'asc' },
          include: {
            user: {
              select: {
                id: true,
                username: true,
                displayName: true,
                avatarId: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });

    return {
      room: joinedRoom,
      previousRoomId,
    };
  }

  private async cleanupPreviousRoom(roomId: string | undefined): Promise<void> {
    if (!roomId) return;

    try {
      const previousRoom = await this.prisma.room.findUnique({
        where: { id: roomId },
        select: {
          status: true,
          game: {
            select: {
              id: true,
              phase: true,
            },
          },
          players: {
            select: { userId: true },
          },
        },
      });

      if (!previousRoom || previousRoom.status !== 'FINISHED') {
        return;
      }

      // Ne rien supprimer tant qu'un joueur appartient encore à la room.
      if (previousRoom.players.length > 0) {
        return;
      }

      if (previousRoom.game) {
        if (!this.isTerminalGamePhase(previousRoom.game.phase)) {
          return;
        }

        await this.cleanupTerminalGameAndRoom(previousRoom.game.id, roomId);

        return;
      }

      // Room terminée sans Game associé.
      await this.prisma.room.deleteMany({
        where: {
          id: roomId,
          status: 'FINISHED',
          players: { none: {} },
        },
      });
    } catch (error: unknown) {
      this.logger.warn(
        `Could not clean up previous room ${roomId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async regenerateInviteCode(roomId: string, userId: number) {
    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      select: {
        id: true,
        hostId: true,
        isPrivate: true,
        status: true,
      },
    });

    if (!room) {
      throw new NotFoundException('Room not found');
    }

    if (room.hostId !== userId) {
      throw new ForbiddenException(
        'Only the host can regenerate the invite code',
      );
    }

    if (!room.isPrivate) {
      throw new ConflictException(
        'Invite codes are only available for private rooms',
      );
    }

    if (room.status !== 'WAITING') {
      throw new ConflictException(
        'Invite code cannot be regenerated after the game starts',
      );
    }

    const inviteCode = generateInviteCode();
    const inviteCodeHash = hashInviteCode(inviteCode);

    const updated = await this.prisma.room.updateMany({
      where: {
        id: roomId,
        hostId: userId,
        isPrivate: true,
        status: 'WAITING',
      },
      data: {
        inviteCode: inviteCodeHash,
      },
    });

    if (updated.count !== 1) {
      throw new ConflictException('Room changed. Please try again.');
    }

    return { inviteCode };
  }

  // ===========================================================================
  // 6. GAME LIFECYCLE AND CLEANUP HELPERS
  // ===========================================================================

  private isTerminalGamePhase(
    phase: string | null | undefined,
  ): phase is 'FINISHED' | 'TERMINATED' {
    return phase === 'FINISHED' || phase === 'TERMINATED';
  }

  private async handleGameEnded(result: GameFinalResult): Promise<void> {
    if (result.status !== 'FINISHED' && result.status !== 'TERMINATED') {
      return;
    }

    try {
      const update = await this.prisma.room.updateMany({
        where: {
          id: result.roomId,
          status: 'IN_GAME',
        },
        data: {
          status: 'FINISHED',
        },
      });

      // Prevent duplicate notifications if the room was already finished.
      if (update.count !== 1) {
        return;
      }

      this.roomEventPublisher.publishRoomFinished({
        roomId: result.roomId,
        gameId: result.gameId,
        status: result.status,
        winner: result.winner,
        reason: result.reason,
        endedAt: result.endedAt,
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2024') {
          throw new ServiceUnavailableException(
            'Database temporarily unavailable',
          );
        }

        if (error.code === 'P2034') {
          throw new ConflictException(
            'Concurrent room modification. Please retry.',
          );
        }
      }

      if (error instanceof Prisma.PrismaClientInitializationError) {
        if (error.errorCode === 'P1001' || error.errorCode === 'P1002') {
          throw new ServiceUnavailableException(
            'Database temporarily unavailable',
          );
        }
      }

      throw error;
    }
  }

  private async deleteTerminalGameGraph(
    tx: GameGraphTransaction,
    gameId: string,
  ): Promise<boolean> {
    // Restrict FKs: Votes/Clues -> GameRound & GamePlayer; GameRound -> Game
    // & GamePlayer; GamePlayer -> Game; Game -> Room.
    await tx.vote.deleteMany({
      where: { round: { gameId } },
    });
    await tx.clue.deleteMany({
      where: { round: { gameId } },
    });
    await tx.gameRound.deleteMany({
      where: { gameId },
    });
    await tx.gamePlayer.deleteMany({
      where: { gameId },
    });
    const deletedGame = await tx.game.deleteMany({
      where: { id: gameId },
    });

    return deletedGame.count === 1;
  }

  private async cleanupTerminalGameAndRoom(
    gameId: string,
    roomId: string,
  ): Promise<void> {
    const deletedGameId = await this.prisma.$transaction(async (tx) => {
      const lockedRoom = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE
      `;

      if (lockedRoom.length === 0) {
        return null;
      }

      const room = await tx.room.findUnique({
        where: { id: roomId },
        select: { status: true },
      });

      if (!room || room.status !== 'FINISHED') {
        return null;
      }

      const game = await tx.game.findUnique({
        where: { id: gameId },
        select: {
          id: true,
          phase: true,
          roomId: true,
        },
      });

      if (
        !game ||
        game.roomId !== roomId ||
        !this.isTerminalGamePhase(game.phase)
      ) {
        return null;
      }

      // Preserve the game data while room members still need the final result.
      const remainingPlayers = await tx.roomPlayer.count({
        where: { roomId },
      });

      if (remainingPlayers > 0) {
        return null;
      }

      const gameWasDeleted = await this.deleteTerminalGameGraph(tx, gameId);

      const deletedRoom = await tx.room.deleteMany({
        where: {
          id: roomId,
          status: 'FINISHED',
        },
      });

      if (deletedRoom.count !== 1) {
        throw new ConflictException(
          'Room changed during terminal game cleanup',
        );
      }
      return gameWasDeleted ? gameId : null;
    });
    if (deletedGameId) {
      await this.gameEventsService.publish({
        name: 'game.deleted',
        roomId,
        payload: {
          gameId: deletedGameId,
        },
      });
    }
  }
}
