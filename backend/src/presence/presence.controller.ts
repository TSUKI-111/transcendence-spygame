import {
  Controller,
  Get,
  Header,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard.js';
import type { RequestWithUser } from '../auth/types/request-with-user.type.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PresenceService } from './presence.service.js';

type FriendPresence = {
  userId: number;
  online: boolean;
};

@Controller('friends/presence')
@UseGuards(SessionAuthGuard)
export class PresenceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly presence: PresenceService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(
    @Req() req: RequestWithUser,
  ): Promise<FriendPresence[]> {
    if (!req.user) {
      throw new UnauthorizedException('Authentication required');
    }

    const userId = req.user.id;

    const friendships = await this.prisma.friendship.findMany({
      where: {
        status: 'ACCEPTED',
        OR: [
          { requesterId: userId },
          { recipientId: userId },
        ],
      },
      select: {
        requesterId: true,
        recipientId: true,
      },
      orderBy: {
        id: 'asc',
      },
    });

    return friendships.map((friendship) => {
      const friendId =
        friendship.requesterId === userId
          ? friendship.recipientId
          : friendship.requesterId;

      return {
        userId: friendId,
        online: this.presence.isOnline(friendId),
      };
    });
  }
}
