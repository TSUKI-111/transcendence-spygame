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
import { AuthThrottleGuard } from '../src/auth/guards/auth-throttle.guard.js';

const TEST_DATABASE = 'transcendence_test';
const ORIGIN = 'https://localhost:8443';

describe('Friends — requests, consent and isolation', () => {
  let app: INestApplication<App> | undefined;
  let prisma: PrismaService;
  let databaseVerified = false;

  const suffix = randomBytes(6).toString('hex');

  function makeAccount(label: string) {
    return {
      username: `friend_${label}_${suffix}`,
      displayName: `${label}_${suffix}`,
      email: `friend_${label}_${suffix}@example.com`,
      password: 'A secret phrase used for testing1!',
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
        // Delete only accounts created by this execution.
        // Related sessions and friendships are deleted by cascade.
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

  it('enforces consent, request isolation and reciprocal friendships', async () => {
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

    async function readRequests(cookie: string) {
      const response = await request(server)
        .get('/friends/requests')
        .set('Cookie', cookie)
        .expect(200);

      return response.body;
    }

    function sendRequest(cookie: string, username: string) {
      return request(server)
        .post('/friends/requests')
        .set('Origin', ORIGIN)
        .set('Cookie', cookie)
        .send({ username });
    }

    function act(
      cookie: string,
      requestId: number,
      action: 'accept' | 'decline',
    ) {
      return request(server)
        .post(`/friends/requests/${requestId}/${action}`)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie);
    }

    function remove(cookie: string, friendId: number) {
      return request(server)
        .delete(`/friends/${friendId}`)
        .set('Origin', ORIGIN)
        .set('Cookie', cookie);
    }

    function getRequestId(body: { id?: unknown }): number {
      if (
        typeof body.id !== 'number' ||
        !Number.isSafeInteger(body.id) ||
        body.id < 1
      ) {
        throw new Error('Invalid friend request ID');
      }

      return body.id;
    }

    const a = await registerAndLogin(accountA);
    const b = await registerAndLogin(accountB);
    const c = await registerAndLogin(accountC);

    async function expectNoFriends() {
      for (const user of [a, b, c]) {
        expect(await readFriends(user.cookie)).toEqual([]);
      }
    }

    async function expectNoRequests() {
      for (const user of [a, b, c]) {
        expect(await readRequests(user.cookie)).toEqual({
          incoming: [],
          outgoing: [],
        });
      }
    }

    // Every route requires an authenticated session.
    await request(server).get('/friends').expect(401);
    await request(server).get('/friends/requests').expect(401);

    await request(server)
      .post('/friends/requests')
      .set('Origin', ORIGIN)
      .send({ username: accountB.username })
      .expect(401);

    for (const action of ['accept', 'decline']) {
      await request(server)
        .post(`/friends/requests/1/${action}`)
        .set('Origin', ORIGIN)
        .expect(401);
    }

    await request(server)
      .delete(`/friends/${b.profile.id}`)
      .set('Origin', ORIGIN)
      .expect(401);

    // The former immediate-friendship endpoint must be unavailable.
    await request(server)
      .post('/friends')
      .set('Origin', ORIGIN)
      .set('Cookie', a.cookie)
      .send({ username: accountB.username })
      .expect(404);

    await expectNoFriends();
    await expectNoRequests();

    // Self-requests and unknown recipients are rejected.
    await sendRequest(a.cookie, accountA.username).expect(400);
    await sendRequest(a.cookie, `missing_${suffix}`).expect(404);

    // The requester identity must come from the session.
    const injectedIdentity = await request(server)
      .post('/friends/requests')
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

    await request(server)
      .post('/friends/requests')
      .set('Origin', 'https://external.example')
      .set('Cookie', a.cookie)
      .send({ username: accountB.username })
      .expect(403);

    await expectNoRequests();

    // A sends B an invitation. No friendship exists yet.
    const sent = await sendRequest(
      a.cookie,
      accountB.username,
    ).expect(201);

    const firstRequestId = getRequestId(sent.body);

    expect(sent.body).toEqual({
      id: firstRequestId,
      status: 'PENDING',
      createdAt: expect.any(String),
      requester: a.profile,
      recipient: b.profile,
    });

    const pending = await prisma.friendship.findUniqueOrThrow({
      where: { id: firstRequestId },
    });

    expect(pending.requesterId).toBe(a.profile.id);
    expect(pending.recipientId).toBe(b.profile.id);
    expect(pending.status).toBe('PENDING');
    expect(pending.acceptedAt).toBeNull();

    expect(await readRequests(a.cookie)).toEqual({
      incoming: [],
      outgoing: [sent.body],
    });

    expect(await readRequests(b.cookie)).toEqual({
      incoming: [sent.body],
      outgoing: [],
    });

    expect(await readRequests(c.cookie)).toEqual({
      incoming: [],
      outgoing: [],
    });

    await expectNoFriends();

    // Neither direction can create a duplicate pending request.
    await sendRequest(a.cookie, accountB.username).expect(409);
    await sendRequest(b.cookie, accountA.username).expect(409);

    // Only the recipient can accept or decline.
    for (const cookie of [a.cookie, c.cookie]) {
      await act(cookie, firstRequestId, 'accept').expect(404);
      await act(cookie, firstRequestId, 'decline').expect(404);
    }

    // Removing a friend cannot cancel a pending request.
    await remove(a.cookie, b.profile.id).expect(404);

    for (const action of ['accept', 'decline']) {
      await request(server)
        .post(`/friends/requests/${firstRequestId}/${action}`)
        .set('Origin', 'https://external.example')
        .set('Cookie', b.cookie)
        .expect(403);
    }

    expect(await readRequests(b.cookie)).toEqual({
      incoming: [sent.body],
      outgoing: [],
    });

    // Declining deletes the invitation without creating a friendship.
    const declined = await act(
      b.cookie,
      firstRequestId,
      'decline',
    ).expect(204);

    expect(declined.text).toBe('');

    expect(
      await prisma.friendship.findUnique({
        where: { id: firstRequestId },
      }),
    ).toBeNull();

    await act(b.cookie, firstRequestId, 'accept').expect(404);
    await act(b.cookie, firstRequestId, 'decline').expect(404);
    await expectNoFriends();
    await expectNoRequests();

    // A new invitation can be sent after a decline.
    const resent = await sendRequest(
      a.cookie,
      accountB.username,
    ).expect(201);

    const secondRequestId = getRequestId(resent.body);

    const accepted = await act(
      b.cookie,
      secondRequestId,
      'accept',
    ).expect(204);

    expect(accepted.text).toBe('');

    const storedFriendship = await prisma.friendship.findUniqueOrThrow({
      where: { id: secondRequestId },
    });

    expect(storedFriendship.status).toBe('ACCEPTED');
    expect(storedFriendship.acceptedAt).toBeInstanceOf(Date);

    // Each participant sees the other user's public profile.
    expect(await readFriends(a.cookie)).toEqual([b.profile]);
    expect(await readFriends(b.cookie)).toEqual([a.profile]);
    expect(await readFriends(c.cookie)).toEqual([]);
    await expectNoRequests();

    // An accepted relationship cannot be accepted or declined again.
    await act(b.cookie, secondRequestId, 'accept').expect(404);
    await act(b.cookie, secondRequestId, 'decline').expect(404);
    await sendRequest(a.cookie, accountB.username).expect(409);
    await sendRequest(b.cookie, accountA.username).expect(409);

    // An unrelated user cannot remove the relationship.
    await remove(c.cookie, b.profile.id).expect(404);

    await request(server)
      .delete(`/friends/${b.profile.id}`)
      .set('Origin', 'https://external.example')
      .set('Cookie', a.cookie)
      .expect(403);

    expect(await readFriends(a.cookie)).toEqual([b.profile]);
    expect(await readFriends(b.cookie)).toEqual([a.profile]);

    // The requester can remove the accepted friendship for both users.
    await remove(a.cookie, b.profile.id).expect(204);
    await expectNoFriends();
    await remove(a.cookie, b.profile.id).expect(404);

    // Simultaneous opposite requests must create exactly one row.
    const simultaneous = await Promise.all([
      sendRequest(a.cookie, accountB.username),
      sendRequest(b.cookie, accountA.username),
    ]);

    expect(
      simultaneous.map((response) => response.status).sort(),
    ).toEqual([201, 409]);

    const pairWhere = {
      OR: [
        {
          requesterId: a.profile.id,
          recipientId: b.profile.id,
        },
        {
          requesterId: b.profile.id,
          recipientId: a.profile.id,
        },
      ],
    };

    const relationships = await prisma.friendship.findMany({
      where: pairWhere,
    });

    expect(relationships).toHaveLength(1);

    const concurrentRequest = relationships[0]!;

    expect(concurrentRequest.status).toBe('PENDING');
    expect(concurrentRequest.acceptedAt).toBeNull();
    await expectNoFriends();

    const recipientCookie =
      concurrentRequest.recipientId === a.profile.id
        ? a.cookie
        : b.cookie;

    // Only one simultaneous acceptance may transition the request.
    const acceptances = await Promise.all([
      act(recipientCookie, concurrentRequest.id, 'accept'),
      act(recipientCookie, concurrentRequest.id, 'accept'),
    ]);

    expect(
      acceptances.map((response) => response.status).sort(),
    ).toEqual([204, 404]);

    expect(
      await prisma.friendship.count({ where: pairWhere }),
    ).toBe(1);

    expect(await readFriends(a.cookie)).toEqual([b.profile]);
    expect(await readFriends(b.cookie)).toEqual([a.profile]);
    await expectNoRequests();

    // B can also remove an accepted friendship.
    await remove(b.cookie, a.profile.id).expect(204);
    await expectNoFriends();
    await expectNoRequests();

    // Invalid identifiers must be rejected before reaching Prisma.
    for (const invalidId of ['abc', '0', '-1', '2147483648']) {
      for (const action of ['accept', 'decline']) {
        await request(server)
          .post(`/friends/requests/${invalidId}/${action}`)
          .set('Origin', ORIGIN)
          .set('Cookie', b.cookie)
          .expect(400);
      }

      await request(server)
        .delete(`/friends/${invalidId}`)
        .set('Origin', ORIGIN)
        .set('Cookie', a.cookie)
        .expect(400);
    }
  }, 30_000);
});
