import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toPublicUser } from '../users/public-user.mapper.js';
import type { PublicUser } from '../users/public-user.type.js';

const PUBLIC_USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  avatarId: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

const REQUEST_SELECT = {
  id: true,
  createdAt: true,
  requester: {
    select: PUBLIC_USER_SELECT,
  },
  recipient: {
    select: PUBLIC_USER_SELECT,
  },
} satisfies Prisma.FriendshipSelect;

type RequestRecord = Prisma.FriendshipGetPayload<{
  select: typeof REQUEST_SELECT;
}>;

export type FriendRequestResponse = {
  id: number;
  status: 'PENDING';
  createdAt: string;
  requester: PublicUser;
  recipient: PublicUser;
};

export type FriendRequestListResponse = {
  incoming: FriendRequestResponse[];
  outgoing: FriendRequestResponse[];
};

function toFriendRequest(
  request: RequestRecord,
): FriendRequestResponse {
  return {
    id: request.id,
    status: 'PENDING',
    createdAt: request.createdAt.toISOString(),
    requester: toPublicUser(request.requester),
    recipient: toPublicUser(request.recipient),
  };
}

@Injectable()
export class FriendsService {
  constructor(private readonly prisma: PrismaService) {}

  async sendRequest(
    userId: number,
    username: string,
  ): Promise<FriendRequestResponse> {
    const recipient = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true },
    });

    if (!recipient) {
      throw new NotFoundException('User not found');
    }

    if (recipient.id === userId) {
      throw new BadRequestException(
        'You cannot send a friend request to yourself',
      );
    }

    try {
      const request = await this.prisma.friendship.create({
        data: {
          requesterId: userId,
          recipientId: recipient.id,
          status: 'PENDING',
          acceptedAt: null,
        },
        select: REQUEST_SELECT,
      });

      return toFriendRequest(request);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException(
            'A friendship or pending request already exists. ' +
              'If you received a request, accept or decline it instead.',
          );
        }

        if (error.code === 'P2003') {
          throw new NotFoundException(
            'A user in this friend request no longer exists',
          );
        }
      }

      throw error;
    }
  }

  async listRequests(
    userId: number,
  ): Promise<FriendRequestListResponse> {
    const requests = await this.prisma.friendship.findMany({
      where: {
        status: 'PENDING',
        OR: [
          { requesterId: userId },
          { recipientId: userId },
        ],
      },
      select: REQUEST_SELECT,
      orderBy: [
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
    });

    const result: FriendRequestListResponse = {
      incoming: [],
      outgoing: [],
    };

    for (const request of requests) {
      const publicRequest = toFriendRequest(request);

      if (request.recipient.id === userId) {
        result.incoming.push(publicRequest);
      } else {
        result.outgoing.push(publicRequest);
      }
    }

    return result;
  }

  async acceptRequest(
    userId: number,
    requestId: number,
  ): Promise<void> {
    const result = await this.prisma.friendship.updateMany({
      where: {
        id: requestId,
        recipientId: userId,
        status: 'PENDING',
      },
      data: {
        status: 'ACCEPTED',
        acceptedAt: new Date(),
      },
    });

    if (result.count === 0) {
      throw new NotFoundException(
        'Pending incoming friend request not found',
      );
    }
  }

  async declineRequest(
    userId: number,
    requestId: number,
  ): Promise<void> {
    const result = await this.prisma.friendship.deleteMany({
      where: {
        id: requestId,
        recipientId: userId,
        status: 'PENDING',
      },
    });

    if (result.count === 0) {
      throw new NotFoundException(
        'Pending incoming friend request not found',
      );
    }
  }

  async list(userId: number): Promise<PublicUser[]> {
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
        requester: {
          select: PUBLIC_USER_SELECT,
        },
        recipient: {
          select: PUBLIC_USER_SELECT,
        },
      },
      orderBy: [
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
    });

    return friendships.map((friendship) => {
      const friend =
        friendship.requesterId === userId
          ? friendship.recipient
          : friendship.requester;

      return toPublicUser(friend);
    });
  }

  async remove(userId: number, friendId: number): Promise<void> {
    const result = await this.prisma.friendship.deleteMany({
      where: {
        status: 'ACCEPTED',
        OR: [
          {
            requesterId: userId,
            recipientId: friendId,
          },
          {
            requesterId: friendId,
            recipientId: userId,
          },
        ],
      },
    });

    if (result.count === 0) {
      throw new NotFoundException('Friendship not found');
    }
  }
}