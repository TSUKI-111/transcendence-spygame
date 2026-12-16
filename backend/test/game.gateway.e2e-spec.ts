import { GameEventsService } from '../src/game/game-events.service.js';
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
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { Server } from 'socket.io';
import { AuthModule } from '../src/auth/auth.module.js';
import { CsrfOriginGuard } from '../src/auth/guards/csrf-origin.guard.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RoomGateway } from '../src/rooms/room.gateway.js';
import { RoomsService } from '../src/rooms/rooms.service.js';
import { RoomEventsPublisher } from '../src/rooms/events/room-events.publisher.js';
import { GameGateway } from '../src/game/game.gateway.js';
import { GameService } from '../src/game/game.service.js';
import { SocketServerRef } from '../src/rooms/socket-server-ref.service.js';
import { GamePresenceLifecycleService } from '../src/game/game-presence-lifecycle.service.js';
import { GamePresenceService } from '../src/game/game-presence.service.js';
import { AuthThrottleGuard } from '../src/auth/guards/auth-throttle.guard.js';

const TEST_DATABASE = 'transcendence_test';
const ORIGIN = 'https://localhost:8443';
const COOKIE_NAME = '__Host-spygame_session';

describe('GameGateway Socket.IO E2E', () => {
  beforeEach(() => {
    getPlayerState.mockReset();
    canReceiveGameEvents.mockReset();
  });
  let app: INestApplication | undefined;
  let prisma: PrismaService;
  let baseUrl: string;
  let userId: number;
  let socketServer: Server;
  let databaseVerified = false;

  const getPlayerState = vi.fn();
  const canReceiveGameEvents = vi.fn();
  const clients = new Set<ClientSocket>();
  const suffix = randomBytes(8).toString('hex');

  const account = {
    username: `game_ws_${suffix}`,
    displayName: 'Game WebSocket Test',
    email: `game_ws_${suffix}@example.com`,
    password: 'A secure password for testing1!',
  };

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl || new URL(databaseUrl).pathname !== `/${TEST_DATABASE}`) {
      throw new Error('DATABASE_URL must target transcendence_test');
    }

    vi.stubEnv('APP_ORIGIN', ORIGIN);

    const moduleRef = await Test.createTestingModule({
      imports: [AuthModule],
      providers: [
        RoomGateway,
        RoomEventsPublisher,
        GameGateway,
        GameEventsService,
        SocketServerRef,
        GamePresenceService,
        {
          provide: GamePresenceLifecycleService,
          useValue: {
            reconnectFromRoom: vi.fn(),

            reconnect: vi.fn(
              (_socket: unknown, gameId: string, userId: number) =>
                getPlayerState(gameId, userId),
            ),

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
          provide: GameService,
          useValue: { getPlayerState, canReceiveGameEvents },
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

    const gateway = moduleRef.get(GameGateway);
    const originalAfterInit = gateway.afterInit.bind(gateway);
    vi.spyOn(gateway, 'afterInit').mockImplementation((server: Server) => {
      originalAfterInit(server);
      socketServer = server;
    });

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);

    const rows = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT current_database() AS name
    `;

    if (rows[0]?.name !== TEST_DATABASE) {
      throw new Error('Connected to the wrong database');
    }
    databaseVerified = true;

    const registration = await request(baseUrl)
      .post('/auth/register')
      .set('Origin', ORIGIN)
      .send(account)
      .expect(201);

    userId = registration.body.id;
    expect(userId).toEqual(expect.any(Number));
  }, 30_000);

  async function login(): Promise<string> {
    const response = await request(baseUrl)
      .post('/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: account.email, password: account.password })
      .expect(200);

    const raw = response.headers['set-cookie'];
    const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const header = cookies.find((cookie) =>
      cookie.startsWith(`${COOKIE_NAME}=`),
    );

    if (!header) throw new Error('Session cookie is missing');
    return header.split(';')[0]!;
  }

  async function connect(cookie: string): Promise<ClientSocket> {
    const client = io(baseUrl, {
      transports: ['websocket'],
      extraHeaders: { Origin: ORIGIN, Cookie: cookie },
      autoConnect: false,
      reconnection: false,
      forceNew: true,
      timeout: 3000,
    });

    clients.add(client);

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        client.disconnect();
        reject(new Error('Socket connection timeout'));
      }, 5000);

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

  it('returns private game state to an authenticated player', async () => {
    const gameId = '11111111-1111-4111-8111-111111111111';
    const state = { gameId, role: 'DETECTIVE', secretWord: 'OCEAN' };
    getPlayerState.mockResolvedValue(state);

    const cookie = await login();
    const client = await connect(cookie);

    try {
      const response = await client
        .timeout(3000)
        .emitWithAck('game.get_state', { gameId });

      expect(getPlayerState).toHaveBeenCalledWith(gameId, userId);
      expect(response).toEqual({ ok: true, state });
    } finally {
      client.disconnect();
    }
  });

  it('does not broadcast private state to another socket', async () => {
    const gameId = '11111111-1111-4111-8111-111111111111';
    const state = { gameId, role: 'SPY' };

    getPlayerState.mockResolvedValue(state);

    const cookie = await login();
    const alice = await connect(cookie);
    const bob = await connect(cookie);
    const bobReceivedState = vi.fn();

    bob.on('game.state', bobReceivedState);

    try {
      const response = await alice
        .timeout(3000)
        .emitWithAck('game.get_state', { gameId });

      expect(response).toEqual({ ok: true, state });
      expect(getPlayerState).toHaveBeenCalledWith(gameId, userId);
      expect(bobReceivedState).not.toHaveBeenCalled();
    } finally {
      alice.disconnect();
      bob.disconnect();
    }
  });
  it('broadcasts game events to authorized players', async () => {
    const gameId = '11111111-1111-4111-8111-111111111111';
    const roomId = '22222222-2222-4222-8222-222222222222';
    const cookie = await login();
    const client = await connect(cookie);
    try {
      client.emit('room.join', { roomId });
      await vi.waitFor(
        () => {
          const members = socketServer.sockets.adapter.rooms.get(roomId);
          expect(members?.has(client.id!)).toBe(true);
        },
        {
          timeout: 3000,
          interval: 20,
        },
      );
      const receivedEvent = new Promise<unknown>((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error('Timeout waiting for game.phase_changed'));
        }, 3000);
        client.once('game.phase_changed', (payload) => {
          clearTimeout(timeout);
          resolve(payload);
        });
      });
      canReceiveGameEvents.mockResolvedValue(true);
      const event = {
        name: 'game.phase_changed' as const,
        roomId,
        payload: {
          gameId,
          roomId,
          phase: 'DISCUSSION' as const,
          roundNumber: 1,
          phaseEndsAt: new Date().toISOString(),
        },
      };
      const gameEvents = app!.get(GameEventsService);
      await gameEvents.publish(event);
      expect(canReceiveGameEvents).toHaveBeenCalledWith(gameId, userId);
      expect(await receivedEvent).toEqual(event.payload);
    } finally {
      client.disconnect();
    }
  });

  afterAll(async () => {
    for (const client of clients) client.disconnect();

    try {
      if (databaseVerified) {
        await prisma.user.deleteMany({
          where: { email: account.email, username: account.username },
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
});
