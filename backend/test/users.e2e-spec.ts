import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { UsersModule } from '../src/users/users.module.js';
import { CsrfOriginGuard } from '../src/auth/guards/csrf-origin.guard.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuthThrottleGuard } from '../src/auth/guards/auth-throttle.guard.js';

const TEST_DATABASE = 'transcendence_test';
const ORIGIN = 'https://localhost:8443';
const COOKIE_NAME = '__Host-spygame_session';

describe('Users — public profile access', () => {
  let app: INestApplication<App> | undefined;
  let prisma: PrismaService;
  let databaseVerified = false;

  const suffix = randomBytes(6).toString('hex');
  const accounts = ['a', 'b'].map((label) => ({
    username: `users_${label}_${suffix}`,
    displayName: `User${label}${suffix}`,
    email: `users_${label}_${suffix}@example.com`,
    password: 'A secure password for profile tests1!',
    avatarId: 3,
  }));

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;

    if (
      !databaseUrl ||
      new URL(databaseUrl).pathname !== `/${TEST_DATABASE}`
    ) {
      throw new Error(
        'Tests refused: DATABASE_URL must target transcendence_test',
      );
    }

    vi.stubEnv('APP_ORIGIN', ORIGIN);

    const moduleRef = await Test.createTestingModule({
      imports: [UsersModule],
      providers: [
        {
          provide: APP_GUARD,
          useClass: CsrfOriginGuard,
        },
      ],
    })
      .overrideGuard(AuthThrottleGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();

    prisma = app.get(PrismaService);

    const rows = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT current_database() AS name
    `;

    if (rows[0]?.name !== TEST_DATABASE) {
      throw new Error('The connection does not target the test database');
    }

    databaseVerified = true;
  }, 30_000);

  afterAll(async () => {
    try {
      if (databaseVerified) {
        await prisma.user.deleteMany({
          where: {
            OR: accounts.map(({ email, username }) => ({
              email,
              username,
            })),
          },
        });
      }
    } finally {
      try {
        await app?.close();
      } finally {
        vi.unstubAllEnvs();
      }
    }
  }, 30_000);

  it('exposes only profile fields to authenticated users', async () => {
    if (!app || !databaseVerified) {
      throw new Error('Test application or database is not initialized');
    }

    const server = app.getHttpServer();
    const accountA = accounts[0]!;
    const accountB = accounts[1]!;

    const registrationA = await request(server)
      .post('/auth/register')
      .set('Origin', ORIGIN)
      .send(accountA)
      .expect(201);

    const registrationB = await request(server)
      .post('/auth/register')
      .set('Origin', ORIGIN)
      .send(accountB)
      .expect(201);

    const idA: number = registrationA.body.id;
    const idB: number = registrationB.body.id;

    expect(idA).toEqual(expect.any(Number));
    expect(idB).toEqual(expect.any(Number));
    expect(idA).not.toBe(idB);

    await request(server).get(`/users/${idB}`).expect(401);

    await request(server)
      .get(`/users/${idB}`)
      .set('Cookie', `${COOKIE_NAME}=invalid`)
      .expect(401);

    const login = await request(server)
      .post('/auth/login')
      .set('Origin', ORIGIN)
      .send({
        email: accountA.email,
        password: accountA.password,
      })
      .expect(200);

    const raw = login.headers['set-cookie'];
    const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const sessionHeader = cookies.find((cookie) =>
      cookie.startsWith(`${COOKIE_NAME}=`),
    );

    if (!sessionHeader) {
      throw new Error('Session cookie is missing');
    }

    const cookie = sessionHeader.split(';')[0]!;

    const profile = await request(server)
      .get(`/users/${idB}`)
      .set('Cookie', cookie)
      .expect(200);

    // Exact equality also rejects unexpected fields such as email.
    expect(profile.body).toEqual({
      id: idB,
      displayName: accountB.displayName,
      avatarId: 3,
      avatarUrl: null,
    });
    expect(profile.headers['cache-control']).toBe('no-store');

    // This fixture tests URL serialization, not image upload or delivery.
    const avatarUrl =
      '/uploads/avatars/00000000-0000-4000-8000-000000000001.webp';

    await prisma.user.update({
      where: { id: idB },
      data: { avatarId: null, avatarUrl },
    });

    const customProfile = await request(server)
      .get(`/users/${idB}`)
      .set('Cookie', cookie)
      .expect(200);

    expect(customProfile.body).toEqual({
      id: idB,
      displayName: accountB.displayName,
      avatarId: null,
      avatarUrl,
    });

    await prisma.user.update({
      where: { id: idB },
      data: { avatarId: null, avatarUrl: null },
    });

    const fallbackProfile = await request(server)
      .get(`/users/${idB}`)
      .set('Cookie', cookie)
      .expect(200);

    expect(fallbackProfile.body).toEqual({
      id: idB,
      displayName: accountB.displayName,
      avatarId: null,
      avatarUrl: null,
    });

    for (const invalidId of [
      'abc',
      '0',
      '-1',
      '1.5',
      '2147483648',
      '999999999999999999999',
    ]) {
      await request(server)
        .get(`/users/${invalidId}`)
        .set('Cookie', cookie)
        .expect(400);
    }

    // Delete only this test's target to obtain a guaranteed missing ID.
    await prisma.user.delete({ where: { id: idB } });

    await request(server)
      .get(`/users/${idB}`)
      .set('Cookie', cookie)
      .expect(404);

    await request(server)
      .post('/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .expect(200);

    await request(server)
      .get(`/users/${idA}`)
      .set('Cookie', cookie)
      .expect(401);
  }, 30_000);
});
