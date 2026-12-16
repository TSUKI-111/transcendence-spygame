import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { io } from 'socket.io-client';
import type { Socket as ClientSocket } from 'socket.io-client';
import type { Server } from 'socket.io';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { AuthModule } from '../src/auth/auth.module.js';
import { CsrfOriginGuard } from '../src/auth/guards/csrf-origin.guard.js';
import { FriendsModule } from '../src/friends/friends.module.js';
import { PresenceModule } from '../src/presence/presence.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RoomGateway } from '../src/rooms/room.gateway.js';
import { RoomEventsPublisher } from '../src/rooms/events/room-events.publisher.js';
import { RoomsService } from '../src/rooms/rooms.service.js';
import { SocketServerRef } from '../src/rooms/socket-server-ref.service.js';
import { GamePresenceLifecycleService } from '../src/game/game-presence-lifecycle.service.js';
import { AuthThrottleGuard } from '../src/auth/guards/auth-throttle.guard.js';

const TEST_DATABASE = 'transcendence_test';
const ORIGIN = 'https://localhost:8443';
const COOKIE_NAME = '__Host-spygame_session';

describe('Presence — privacy and multiple sessions', () => {
  let app: INestApplication | undefined;
  let prisma: PrismaService;
  let socketServer: Server | undefined;
  let baseUrl: string;
  let databaseVerified = false;

  const clients = new Set<ClientSocket>();
  const suffix = randomBytes(6).toString('hex');

  function makeAccount(label: string) {
    return {
      username: `presence_${label}_${suffix}`,
      displayName: `${label}_${suffix}`,
      email: `presence_${label}_${suffix}@example.com`,
      password: 'Une phrase secrete pour tester1!',
    };
  }

  const accountA = makeAccount('a');
  const accountB = makeAccount('b');
  const accountC = makeAccount('c');
  const accounts = [accountA, accountB, accountC];

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;

    if (!databaseUrl || new URL(databaseUrl).pathname !== `/${TEST_DATABASE}`) {
      throw new Error(
        'Tests refused: DATABASE_URL must target transcendence_test',
      );
    }

    vi.stubEnv('APP_ORIGIN', ORIGIN);

    const moduleRef = await Test.createTestingModule({
      imports: [AuthModule, FriendsModule, PresenceModule],
      providers: [
        RoomGateway,
        RoomEventsPublisher,
        SocketServerRef,
        {
          provide: GamePresenceLifecycleService,
          useValue: {
            reconnectFromRoom: vi.fn(),
            reconnect: vi.fn(),
            disconnect: vi.fn(),
          },
        },
        {
          provide: RoomsService,
          useValue: {
            verifyPlayerMembership: vi.fn(),
            findWaitingRoomMemberships: vi.fn().mockResolvedValue([]),
          },
        },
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

    const initSpy = vi.spyOn(app.get(RoomGateway), 'afterInit');

    try {
      await app.listen(0, '127.0.0.1');
      socketServer = initSpy.mock.calls[0]?.[0];

      if (!socketServer) {
        throw new Error('Socket.IO server is not initialized');
      }
    } finally {
      initSpy.mockRestore();
    }

    baseUrl = await app.getUrl();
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
      // Fermer aussi les sockets côté serveur avant le nettoyage en base.
      socketServer?.disconnectSockets(true);

      for (const client of clients) {
        client.disconnect();
      }

      if (databaseVerified) {
        await prisma.user.deleteMany({
          where: {
            OR: accounts.map((account) => ({
              username: account.username,
              email: account.email,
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

  async function register(account: ReturnType<typeof makeAccount>) {
    const response = await request(baseUrl)
      .post('/auth/register')
      .set('Origin', ORIGIN)
      .send(account)
      .expect(201);

    const id: unknown = response.body.id;

    if (typeof id !== 'number' || !Number.isInteger(id)) {
      throw new Error('Invalid user ID');
    }

    return id;
  }

  async function login(
    account: ReturnType<typeof makeAccount>,
  ): Promise<string> {
    const response = await request(baseUrl)
      .post('/auth/login')
      .set('Origin', ORIGIN)
      .send({
        email: account.email,
        password: account.password,
      })
      .expect(200);

    const raw = response.headers['set-cookie'];
    const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];

    const header = cookies.find((cookie) =>
      cookie.startsWith(`${COOKIE_NAME}=`),
    );

    if (!header) {
      throw new Error('Session cookie is missing');
    }

    return header.split(';')[0]!;
  }

  function connect(cookie?: string): Promise<ClientSocket> {
    const headers: Record<string, string> = { Origin: ORIGIN };

    if (cookie) {
      headers.Cookie = cookie;
    }

    const client = io(baseUrl, {
      transports: ['websocket'],
      extraHeaders: headers,
      autoConnect: false,
      reconnection: false,
      forceNew: true,
      timeout: 3_000,
    });

    clients.add(client);

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        client.disconnect();
        reject(new Error('Connection timed out'));
      }, 5_000);

      client.once('connect', () => {
        clearTimeout(timer);
        resolve(client);
      });

      client.once('connect_error', (error) => {
        clearTimeout(timer);
        client.disconnect();
        reject(error);
      });

      client.connect();
    });
  }

  async function readPresence(cookie: string) {
    const response = await request(baseUrl)
      .get('/friends/presence')
      .set('Cookie', cookie)
      .expect(200);

    expect(response.headers['cache-control']).toBe('no-store');

    return response.body;
  }

  async function expectPresence(
    cookie: string,
    expected: Array<{ userId: number; online: boolean }>,
  ) {
    await vi.waitFor(
      async () => {
        expect(await readPresence(cookie)).toEqual(expected);
      },
      { timeout: 5_000, interval: 50 },
    );
  }

  async function logout(cookie: string) {
    await request(baseUrl)
      .post('/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .expect(200);
  }

  it('tracks sockets per session and exposes only friends', async () => {
    const idA = await register(accountA);
    const idB = await register(accountB);
    await register(accountC);

    const cookieA = await login(accountA);
    const cookieB1 = await login(accountB);
    const cookieB2 = await login(accountB);
    const cookieC = await login(accountC);

    expect(cookieB1).not.toBe(cookieB2);

    // Aucun accès anonyme, en HTTP comme en Socket.IO.
    await request(baseUrl).get('/friends/presence').expect(401);

    await expect(connect()).rejects.toThrow('Unauthorized connection');

    const invitation = await request(baseUrl)
      .post('/friends/requests')
      .set('Origin', ORIGIN)
      .set('Cookie', cookieA)
      .send({ username: accountB.username })
      .expect(201);

    // Pending requests must not expose friends-only presence.
    await expectPresence(cookieA, []);
    await expectPresence(cookieB1, []);
    await expectPresence(cookieC, []);

    await request(baseUrl)
      .post(`/friends/requests/${invitation.body.id}/accept`)
      .set('Origin', ORIGIN)
      .set('Cookie', cookieB1)
      .expect(204);

    // Un login HTTP seul ne rend pas l'utilisateur en ligne.
    await expectPresence(cookieA, [{ userId: idB, online: false }]);
    await expectPresence(cookieB1, [{ userId: idA, online: false }]);
    await expectPresence(cookieC, []);

    const b1First = await connect(cookieB1);
    await expectPresence(cookieA, [{ userId: idB, online: true }]);

    const b1Second = await connect(cookieB1);
    const b2 = await connect(cookieB2);

    // C n'est pas ami avec B, même lorsque B est en ligne.
    await expectPresence(cookieC, []);

    // Fermer un onglet conserve la présence des autres sockets.
    const firstSocketId = b1First.id!;
    b1First.disconnect();

    await vi.waitFor(
      () => {
        expect(socketServer!.sockets.sockets.has(firstSocketId)).toBe(false);
      },
      { timeout: 5_000, interval: 50 },
    );

    await expectPresence(cookieA, [{ userId: idB, online: true }]);

    // Réouvrir un second socket B1 pour tester la révocation groupée.
    const b1Third = await connect(cookieB1);

    await logout(cookieB1);

    await vi.waitFor(
      () => {
        expect(b1Second.connected).toBe(false);
        expect(b1Third.connected).toBe(false);
      },
      { timeout: 5_000, interval: 50 },
    );

    // B2 est une autre session : elle doit rester utilisable.
    expect(b2.connected).toBe(true);

    const profileB2 = await request(baseUrl)
      .get('/auth/me')
      .set('Cookie', cookieB2)
      .expect(200);

    expect(profileB2.body.id).toBe(idB);
    await expectPresence(cookieA, [{ userId: idB, online: true }]);

    // B1 est révoquée pour HTTP et pour une nouvelle connexion.
    await request(baseUrl)
      .get('/friends/presence')
      .set('Cookie', cookieB1)
      .expect(401);

    await expect(connect(cookieB1)).rejects.toThrow('Unauthorized connection');

    expect(b2.connected).toBe(true);

    // Retirer l'amitié masque la présence, même si B reste connecté.
    await request(baseUrl)
      .delete(`/friends/${idB}`)
      .set('Origin', ORIGIN)
      .set('Cookie', cookieA)
      .expect(204);

    await expectPresence(cookieA, []);
    await expectPresence(cookieB2, []);
    expect(b2.connected).toBe(true);

    // Restaurer l'amitié retrouve immédiatement la présence de B.
    const restoredInvitation = await request(baseUrl)
      .post('/friends/requests')
      .set('Origin', ORIGIN)
      .set('Cookie', cookieA)
      .send({ username: accountB.username })
      .expect(201);

    // B is connected, but a pending request must not reveal presence.
    expect(b2.connected).toBe(true);
    await expectPresence(cookieA, []);
    await expectPresence(cookieB2, []);

    // B1 was revoked earlier. Accept using the valid B2 session.
    await request(baseUrl)
      .post(`/friends/requests/${restoredInvitation.body.id}/accept`)
      .set('Origin', ORIGIN)
      .set('Cookie', cookieB2)
      .expect(204);

    await expectPresence(cookieA, [{ userId: idB, online: true }]);

    // Révoquer la dernière session connectée rend B hors ligne.
    await logout(cookieB2);

    await vi.waitFor(
      () => {
        expect(b2.connected).toBe(false);
      },
      { timeout: 5_000, interval: 50 },
    );

    await expectPresence(cookieA, [{ userId: idB, online: false }]);
    await expectPresence(cookieC, []);
  }, 30_000);
});
