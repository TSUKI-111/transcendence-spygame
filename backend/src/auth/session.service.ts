import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthenticatedUser } from './types/authenticated-user.type.js';
import { SessionConnectionsService } from './session-connections.service.js';


const SESSION_DURATION_MS = 24 * 60 * 60 * 1000;
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: SessionConnectionsService,
  ) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async create(
    userId: number,
  ): Promise<{ token: string; expiresAt: Date }> {
    const now = new Date();

    // Remove expired sessions before creating a new authenticated session.
    await this.prisma.session.deleteMany({
      where: {
        expiresAt: {
          lte: now,
        },
      },
    });

    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

    await this.prisma.session.create({
      data: {
        userId,
        tokenHash: this.hashToken(token),
        expiresAt,
      },
    });

    return { token, expiresAt };
  }

  async validate(token: string): Promise<AuthenticatedUser | null> {
    const session = await this.validateWithExpiry(token);

    return session ? session.user : null;
  }

  async validateWithExpiry(
    token: string,
  ): Promise<{
    user: AuthenticatedUser;
    expiresAt: Date;
  } | null> {
    if (!TOKEN_PATTERN.test(token)) {
      return null;
    }

    const session = await this.prisma.session.findUnique({
      where: {
        tokenHash: this.hashToken(token),
      },
      select: {
        userId: true,
        expiresAt: true,
      },
    });

    if (!session || session.expiresAt.getTime() <= Date.now()) {
      return null;
    }

    return {
      user: { id: session.userId },
      expiresAt: session.expiresAt,
    };
  }
  async revoke(token: string): Promise<void> {
    if (!TOKEN_PATTERN.test(token)) {
      return;
    }

    const tokenHash = this.hashToken(token);

    await this.prisma.session.deleteMany({
      where: { tokenHash },
    });

    this.connections.revoke(tokenHash);
  }
}