import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service.js';
import {
  ChatChannel,
  ConnectionStatus,
  GamePhase,
  ParticipationStatus,
  RoomStatus,
} from '../../generated/prisma/client.js';

@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------------------------
  // 1. MESSAGE SENDING AND CHANNEL ACCESS
  // ---------------------------------------------------------------------------

  async sendMessage(roomId: string, userId: number, content: string) {
    await this.verifyMembership(roomId, userId);

    const trimmedContent = content.trim();

    if (!trimmedContent) {
      throw new ConflictException('Message cannot be empty');
    }

    if (trimmedContent.length > 300) {
      throw new ConflictException('Message cannot exceed 300 characters');
    }

    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      select: {
        status: true,
        game: {
          select: {
            phase: true,
            phaseEndsAt: true,
            players: {
              where: { userId },
              select: {
                participationStatus: true,
                connectionStatus: true,
              },
            },
          },
        },
      },
    });

    if (!room) {
      throw new NotFoundException('Room not found');
    }

    let channel: ChatChannel;

    if (room.status === RoomStatus.WAITING) {
      channel = ChatChannel.LOBBY;
    } else if (
      room.status === RoomStatus.IN_GAME &&
      room.game?.phase === GamePhase.DISCUSSION
    ) {
      const player = room.game.players[0];

      if (
        !player ||
        player.participationStatus !== ParticipationStatus.ACTIVE ||
        player.connectionStatus !== ConnectionStatus.CONNECTED
      ) {
        throw new ForbiddenException('Chat is not available to this player');
      }

      if (
        !room.game.phaseEndsAt ||
        Date.now() >= room.game.phaseEndsAt.getTime()
      ) {
        throw new ForbiddenException(
          'Chat is not available during this game phase',
        );
      }

      channel = ChatChannel.DISCUSSION;
    } else {
      throw new ForbiddenException(
        'Chat is not available during this game phase',
      );
    }

    const message = await this.prisma.chatMessage.create({
      data: {
        roomId,
        userId,
        content: trimmedContent,
        channel,
      },
      select: {
        id: true,
        roomId: true,
        userId: true,
        channel: true,
        content: true,
        createdAt: true,
        user: {
          select: {
            username: true,
            displayName: true,
          },
        },
      },
    });

    return {
      id: message.id,
      roomId: message.roomId,
      userId: message.userId,
      username: message.user.username,
      displayName: message.user.displayName,
      content: message.content,
      channel: message.channel,
      createdAt: message.createdAt,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. MESSAGE HISTORY
  // ---------------------------------------------------------------------------

  async getMessageHistory(roomId: string, userId: number) {
    await this.verifyMembership(roomId, userId);

    const messages = await this.prisma.chatMessage.findMany({
      where: { roomId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        roomId: true,
        userId: true,
        content: true,
        channel: true,
        createdAt: true,
        user: {
          select: {
            username: true,
            displayName: true,
          },
        },
      },
    });

    return messages.reverse().map((message) => ({
      id: message.id,
      roomId: message.roomId,
      userId: message.userId,
      username: message.user.username,
      displayName: message.user.displayName,
      channel: message.channel,
      content: message.content,
      createdAt: message.createdAt,
    }));
  }

  // ---------------------------------------------------------------------------
  // 3. PRIVATE HELPERS
  // ---------------------------------------------------------------------------

  private async verifyMembership(roomId: string, userId: number) {
    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      select: { id: true },
    });

    if (!room) {
      throw new NotFoundException('Room not found');
    }

    const membership = await this.prisma.roomPlayer.findUnique({
      where: {
        roomId_userId: {
          roomId,
          userId,
        },
      },
      select: { userId: true },
    });

    if (!membership) {
      throw new ForbiddenException('You are not a member of this room');
    }
  }
}
