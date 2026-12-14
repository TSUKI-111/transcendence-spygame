import 'reflect-metadata';
import { createHash, randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { TestingModule } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { AuthModule } from '../src/auth/auth.module.js';
import { SessionService } from '../src/auth/session.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const TEST_DATABASE = 'transcendence_test';

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

describe('Session cleanup — PostgreSQL integration', () => {
  it('removes expired sessions and preserves active sessions', async () => {
    const connectionString = process.env.DATABASE_URL;

    if (
      !connectionString ||
      new URL(connectionString).pathname !== `/${TEST_DATABASE}`
    ) {
      throw new Error(
        'Tests refused: DATABASE_URL must target transcendence_test',
      );
    }

    let moduleRef: TestingModule | undefined;
    let prisma: PrismaService | undefined;
    const userIds: number[] = [];

    try {
      moduleRef = await Test.createTestingModule({
        imports: [AuthModule],
      }).compile();

      await moduleRef.init();

      const prismaClient = moduleRef.get(PrismaService);
      if (!prismaClient) {
        throw new Error('PrismaService unavailable');
      }
      prisma = prismaClient;
      const sessions = moduleRef.get(SessionService);

      const databases = await prismaClient.$queryRaw<
        Array<{ name: string }>
      >`SELECT current_database() AS name`;

      if (databases[0]?.name !== TEST_DATABASE) {
        throw new Error('Unexpected database: cleanup test refused');
      }

      const suffix = randomBytes(6).toString('hex');

      // Two users verify that cleanup is not limited to the logging-in user.
      for (const label of ['a', 'b']) {
        const user = await prismaClient.user.create({
          data: {
            username: `cleanup_${label}_${suffix}`,
            displayName: `Clean${label}${suffix}`,
            email: `cleanup_${label}_${suffix}@example.com`,
            // These fixtures never authenticate using a password.
            passwordHash: 'unused-cleanup-test-fixture',
          },
          select: { id: true },
        });

        userIds.push(user.id);
      }

      const firstUserId = userIds[0]!;
      const secondUserId = userIds[1]!;
      const expiredTokenA = randomBytes(32).toString('hex');
      const expiredTokenB = randomBytes(32).toString('hex');
      const activeToken = randomBytes(32).toString('hex');

      const expiredAt = new Date(Date.now() - 60_000);
      const activeExpiresAt = new Date(Date.now() + 3_600_000);

      await prismaClient.session.createMany({
        data: [
          {
            userId: firstUserId,
            tokenHash: hashToken(expiredTokenA),
            expiresAt: expiredAt,
          },
          {
            userId: secondUserId,
            tokenHash: hashToken(expiredTokenB),
            expiresAt: expiredAt,
          },
          {
            userId: secondUserId,
            tokenHash: hashToken(activeToken),
            expiresAt: activeExpiresAt,
          },
        ],
      });

      // Run the real session creation method and its cleanup.
      const created = await sessions.create(firstUserId);

      const remaining = await prismaClient.session.findMany({
        where: {
          userId: { in: userIds },
        },
        select: {
          tokenHash: true,
          userId: true,
          expiresAt: true,
        },
      });

      expect(remaining).toHaveLength(2);

      expect(remaining).toEqual(
        expect.arrayContaining([
          {
            tokenHash: hashToken(activeToken),
            userId: secondUserId,
            expiresAt: activeExpiresAt,
          },
          {
            tokenHash: hashToken(created.token),
            userId: firstUserId,
            expiresAt: created.expiresAt,
          },
        ]),
      );

      expect(await sessions.validate(expiredTokenA)).toBeNull();
      expect(await sessions.validate(expiredTokenB)).toBeNull();

      expect(await sessions.validate(activeToken)).toEqual({
        id: secondUserId,
      });

      expect(await sessions.validate(created.token)).toEqual({
        id: firstUserId,
      });
    } finally {
      try {
        if (prisma && userIds.length > 0) {
          // User deletion also removes their sessions through onDelete: Cascade.
          await prisma.user.deleteMany({
            where: {
              id: { in: userIds },
            },
          });
        }
      } finally {
        await moduleRef?.close();
      }
    }
  }, 30_000);
});
