import 'reflect-metadata';
import { createHash, randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { describe, expect, it, vi } from 'vitest';

import { AuthModule } from '../src/auth/auth.module.js';
import { SessionService } from '../src/auth/session.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const TEST_DATABASE = 'transcendence_test';
const COOKIE_NAME = '__Host-spygame_session';

describe('Authentication — session status', () => {
  it('reports session state without weakening protected profile access', async () => {
    const connectionString = process.env.DATABASE_URL;

    if (
      !connectionString ||
      new URL(connectionString).pathname !== `/${TEST_DATABASE}`
    ) {
      throw new Error(
        'Tests refused: DATABASE_URL must target transcendence_test',
      );
    }

    vi.stubEnv('APP_ORIGIN', 'https://localhost:8443');

    let app: INestApplication<App> | undefined;
    let prisma: PrismaService | undefined;
    let userId: number | undefined;

    try {
      const moduleRef = await Test.createTestingModule({
        imports: [AuthModule],
      }).compile();

      app = moduleRef.createNestApplication();
      app.use(cookieParser());
      await app.init();

      const prismaClient = app.get(PrismaService);
      prisma = prismaClient;
      const sessions = app.get(SessionService);
      const server = app.getHttpServer();

      const databases = await prismaClient.$queryRaw<
        Array<{ name: string }>
      >`SELECT current_database() AS name`;

      if (databases[0]?.name !== TEST_DATABASE) {
        throw new Error('Unexpected database: session status test refused');
      }

      async function expectLoggedOut(cookie?: string): Promise<void> {
        const statusRequest = request(server).get('/auth/session');

        if (cookie !== undefined) {
          statusRequest.set('Cookie', cookie);
        }

        const response = await statusRequest.expect(200);

        expect(response.body).toEqual({ user: null });
        expect(response.headers['cache-control']).toBe('no-store');

        const profileRequest = request(server).get('/auth/me');

        if (cookie !== undefined) {
          profileRequest.set('Cookie', cookie);
        }

        await profileRequest.expect(401);
      }

      // Missing, malformed and unknown cookies.
      await expectLoggedOut();
      await expectLoggedOut(`${COOKIE_NAME}=invalid-token`);
      await expectLoggedOut(
        `${COOKIE_NAME}=${randomBytes(32).toString('hex')}`,
      );

      const suffix = randomBytes(6).toString('hex');

      const user = await prismaClient.user.create({
        data: {
          username: `status_${suffix}`,
          displayName: `Status${suffix}`,
          email: `status_${suffix}@example.com`,
          // This fixture authenticates through real session tokens.
          passwordHash: 'unused-session-status-test-fixture',
          avatarId: 1,
        },
        select: { id: true },
      });

      userId = user.id;

      const publicProfile = {
        id: user.id,
        username: `status_${suffix}`,
        displayName: `Status${suffix}`,
        avatarId: 1,
        avatarUrl: null,
      };

      const session = await sessions.create(user.id);
      const cookie = `${COOKIE_NAME}=${session.token}`;

      const authenticated = await request(server)
        .get('/auth/session')
        .set('Cookie', cookie)
        .expect(200);

      // Exact equality also prevents additional private fields.
      expect(authenticated.body).toEqual({ user: publicProfile });
      expect(authenticated.headers['cache-control']).toBe('no-store');

      const profile = await request(server)
        .get('/auth/me')
        .set('Cookie', cookie)
        .expect(200);

      expect(profile.body).toEqual(publicProfile);

      // Expired sessions are reported as logged out.
      const tokenHash = createHash('sha256')
        .update(session.token)
        .digest('hex');

      await prismaClient.session.update({
        where: { tokenHash },
        data: {
          expiresAt: new Date(Date.now() - 60_000),
        },
      });

      await expectLoggedOut(cookie);

      // Revoked sessions are reported as logged out.
      const revokedSession = await sessions.create(user.id);
      await sessions.revoke(revokedSession.token);

      await expectLoggedOut(
        `${COOKIE_NAME}=${revokedSession.token}`,
      );

      // A real server error must not become a successful logged-out response.
      const lookup = vi
        .spyOn(prismaClient.session, 'findUnique')
        .mockRejectedValueOnce(new Error('Simulated database failure'));

      try {
        // Suppress the expected Nest error log for this assertion only.
        app.useLogger(false);

        const failure = await request(server)
          .get('/auth/session')
          .set('Cookie', cookie)
          .expect(500);

        expect(failure.body).not.toEqual({ user: null });
      } finally {
        lookup.mockRestore();
      }
    } finally {
      try {
        if (prisma && userId !== undefined) {
          await prisma.user.deleteMany({
            where: { id: userId },
          });
        }
      } finally {
        try {
          await app?.close();
        } finally {
          vi.unstubAllEnvs();
        }
      }
    }
  }, 30_000);
});
