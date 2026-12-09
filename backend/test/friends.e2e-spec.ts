import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AuthModule } from '../src/auth/auth.module.js';
import { CsrfOriginGuard } from '../src/auth/guards/csrf-origin.guard.js';
import { FriendsModule } from '../src/friends/friends.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const TEST_DATABASE = 'transcendence_test';
const ORIGIN = 'https://localhost:8443';

describe('Friends — reciprocity and isolation', () => {
  let app: INestApplication<App> | undefined;
  let prisma: PrismaService;
  let databaseVerified = false;

  const suffix = randomBytes(6).toString('hex');

  function makeAccount(label: string) {
    return {
      username: `friend_${label}_${suffix}`,
      displayName: `${label}_${suffix}`,
      email: `friend_${label}_${suffix}@example.com`,
      password: 'Une phrase secrete pour tester',
      avatarId: label === 'b' ? 8 : 1,
    };
  }

  const accountA = makeAccount('a');
  const accountB = makeAccount('b');
  const accountC = makeAccount('c');
  const accounts = [accountA, accountB, accountC];

  beforeAll(async () => {
    const connectionString = process.env.DATABASE_URL;

    if (
      !connectionString ||
      new URL(connectionString).pathname !== `/${TEST_DATABASE}`
    ) {
      throw new Error(
        'Tests refused: DATABASE_URL must target transcendence_test',
      );
    }

    vi.stubEnv('APP_ORIGIN', ORIGIN);

    const moduleRef = await Test.createTestingModule({
      imports: [AuthModule, FriendsModule],
      providers: [
        {
          provide: APP_GUARD,
          useClass: CsrfOriginGuard,
        },
      ],
    }).compile();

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
        // Suppression limitée aux comptes de cette exécution.
        // Sessions et amitiés sont supprimées par cascade.
        await prisma.user.deleteMany({
          where: {
            OR: accounts.map((account) => ({
              email: account.email,
              username: account.username,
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

  it('protects friend lists and handles reciprocal friendship', async () => {
    if (!app || !databaseVerified) {
      throw new Error('Test application or database is not initialized');
    }

    const server = app.getHttpServer();

    async function registerAndLogin(
      account: ReturnType<typeof makeAccount>,
    ) {
      const registration = await request(server)
        .post('/auth/register')
        .set('Origin', ORIGIN)
        .send(account)
        .expect(201);

      const id: unknown = registration.body.id;

      if (typeof id !== 'number' || !Number.isInteger(id)) {
        throw new Error('Invalid user ID');
      }

      const profile = {
        id,
        username: account.username,
        displayName: account.displayName,
        avatarId: account.avatarId,
        avatarUrl: null,
      };

      expect(registration.body).toEqual(profile);

      const login = await request(server)
        .post('/auth/login')
        .set('Origin', ORIGIN)
        .send({
          email: account.email,
          password: account.password,
        })
        .expect(200);

      const rawCookies = login.headers['set-cookie'];
      const cookies = Array.isArray(rawCookies)
        ? rawCookies
        : rawCookies
          ? [rawCookies]
          : [];

      const sessionHeader = cookies.find((cookie) =>
        cookie.startsWith('__Host-spygame_session='),
      );

      if (!sessionHeader) {
        throw new Error('Session cookie is missing');
      }

      // Supertest utilise HTTP : cookie transmis explicitement.
      return {
        profile,
        cookie: sessionHeader.split(';')[0]!,
      };
    }

    async function readFriends(cookie: string) {
      const response = await request(server)
        .get('/friends')
        .set('Cookie', cookie)
        .expect(200);

      return response.body;
    }

    const a = await registerAndLogin(accountA);
    const b = await registerAndLogin(accountB);
    const c = await registerAndLogin(accountC);

    // 1. Les trois routes refusent les requêtes anonymes.
    await request(server)
      .get('/friends')
      .expect(401);

    await request(server)
      .post('/friends')
      .set('Origin', ORIGIN)
      .send({ username: accountB.username })
      .expect(401);

    await request(server)
      .delete(`/friends/${b.profile.id}`)
      .set('Origin', ORIGIN)
      .expect(401);

    // 2. Les nouveaux comptes n'ont aucun ami.
    for (const user of [a, b, c]) {
      expect(await readFriends(user.cookie)).toEqual([]);
    }

    // 3. Rejets métier : soi-même et utilisateur inconnu.
    await request(server)
      .post('/friends')
      .set('Origin', ORIGIN)
      .set('Cookie', a.cookie)
      .send({ username: accountA.username })
      .expect(400);

    await request(server)
      .post('/friends')
      .set('Origin', ORIGIN)
      .set('Cookie', a.cookie)
      .send({ username: `missing_${suffix}` })
      .expect(404);

    // 4. Le client ne peut pas imposer le demandeur.
    const injectedIdentity = await request(server)
      .post('/friends')
      .set('Origin', ORIGIN)
      .set('Cookie', c.cookie)
      .send({
        username: accountB.username,
        requesterId: a.profile.id,
      })
      .expect(400);

    expect(injectedIdentity.body.message).toContain(
      'property requesterId should not exist',
    );

    // 5. Une origine externe ne peut pas créer l'amitié.
    await request(server)
      .post('/friends')
      .set('Origin', 'https://site-externe.example')
      .set('Cookie', a.cookie)
      .send({ username: accountB.username })
      .expect(403);

    for (const user of [a, b, c]) {
      expect(await readFriends(user.cookie)).toEqual([]);
    }

    // 6. A ajoute B : le profil public de B est retourné.
    const added = await request(server)
      .post('/friends')
      .set('Origin', ORIGIN)
      .set('Cookie', a.cookie)
      .send({ username: accountB.username })
      .expect(201);

    expect(added.body).toEqual(b.profile);

    // Régression : chaque utilisateur doit voir L'AUTRE.
    expect(await readFriends(a.cookie)).toEqual([b.profile]);
    expect(await readFriends(b.cookie)).toEqual([a.profile]);
    expect(await readFriends(c.cookie)).toEqual([]);

    // 7. Doublon dans les deux sens.
    await request(server)
      .post('/friends')
      .set('Origin', ORIGIN)
      .set('Cookie', a.cookie)
      .send({ username: accountB.username })
      .expect(409);

    await request(server)
      .post('/friends')
      .set('Origin', ORIGIN)
      .set('Cookie', b.cookie)
      .send({ username: accountA.username })
      .expect(409);

    // 8. C ne peut pas supprimer l'amitié A-B.
    await request(server)
      .delete(`/friends/${b.profile.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', c.cookie)
      .expect(404);

    // Une origine externe ne peut pas la supprimer non plus.
    await request(server)
      .delete(`/friends/${b.profile.id}`)
      .set('Origin', 'https://site-externe.example')
      .set('Cookie', a.cookie)
      .expect(403);

    expect(await readFriends(a.cookie)).toEqual([b.profile]);
    expect(await readFriends(b.cookie)).toEqual([a.profile]);
    expect(await readFriends(c.cookie)).toEqual([]);

    // 9. A supprime l'amitié pour les deux utilisateurs.
    const removed = await request(server)
      .delete(`/friends/${b.profile.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', a.cookie)
      .expect(204);

    expect(removed.text).toBe('');
    expect(await readFriends(a.cookie)).toEqual([]);
    expect(await readFriends(b.cookie)).toEqual([]);

    // Une deuxième suppression ne trouve plus de relation.
    await request(server)
      .delete(`/friends/${b.profile.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', a.cookie)
      .expect(404);

    // 10. Après un nouvel ajout, B peut aussi supprimer.
    await request(server)
      .post('/friends')
      .set('Origin', ORIGIN)
      .set('Cookie', a.cookie)
      .send({ username: accountB.username })
      .expect(201);

    await request(server)
      .delete(`/friends/${a.profile.id}`)
      .set('Origin', ORIGIN)
      .set('Cookie', b.cookie)
      .expect(204);

    for (const user of [a, b, c]) {
      expect(await readFriends(user.cookie)).toEqual([]);
    }
  }, 30_000);
});
