import 'reflect-metadata';

import { randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';

import cookieParser from 'cookie-parser';
import request from 'supertest';
import { io } from 'socket.io-client';
import type { Socket as ClientSocket } from 'socket.io-client';

import {
  beforeAll,
  afterAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { GameService } from '../src/game/game.service.js';
import { GameEventsService } from '../src/game/game-events.service.js';
import { GamePresenceService } from '../src/game/game-presence.service.js';

const TEST_DATABASE = 'transcendence_test';
const ORIGIN = 'https://localhost:8443';
const COOKIE_NAME = '__Host-spygame_session';

describe('Game Presence — Real Socket.IO E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let gameService: GameService;
  let presence: GamePresenceService;
  let baseUrl: string;

  const clients = new Set<ClientSocket>();
  const suffix = randomBytes(8).toString('hex');
  const account = {
    username: `presence_ws_${suffix}`,
    displayName: `Presence${suffix.slice(0, 8)}`,
    email: `presence_ws_${suffix}@example.com`,
    password: 'A secure password for testing1!',
    };

let userId: number;
let databaseVerified = false;
let roomId: string;
let gameId: string;
const additionalUserIds: number[] = [];

beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL;

  if (
    !databaseUrl ||
    new URL(databaseUrl).pathname !== `/${TEST_DATABASE}`
  ) {
    throw new Error(
      'Unsafe database: expected transcendence_test',
    );
  }

  vi.stubEnv('APP_ORIGIN', ORIGIN);

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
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

  await app.listen(0, '127.0.0.1');

  baseUrl = await app.getUrl();

  prisma = app.get(PrismaService);
  gameService = app.get(GameService);
  presence = app.get(GamePresenceService);

  // Verify the actual PostgreSQL database, not only the URL.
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
  .send(account);



expect(
  registration.status,
  JSON.stringify(registration.body, null, 2),
).toBe(201);

userId = registration.body.id;

expect(userId).toEqual(expect.any(Number));

// Create the game during setup, not inside another test.
await createGameFixture();
}, 30_000);

afterAll(async () => {
  for (const client of clients) {
    client.disconnect();
  }
  if (databaseVerified && prisma) {
    if (gameId) {
        // Find the rounds belonging to our test game.
        const rounds = await prisma.gameRound.findMany({
        where: { gameId },
        select: { id: true },
        });

        const roundIds = rounds.map((round) => round.id);

        // Remove round-dependent records first.
        await prisma.vote.deleteMany({
        where: { roundId: { in: roundIds } },
        });

        await prisma.clue.deleteMany({
        where: { roundId: { in: roundIds } },
        });

        // Remove rounds before game players.
        await prisma.gameRound.deleteMany({
        where: { gameId },
        });

        await prisma.gamePlayer.deleteMany({
        where: { gameId },
        });

        // The game now has no dependent records.
        await prisma.game.deleteMany({
        where: { id: gameId },
        });
    }

    if (roomId) {
        await prisma.roomPlayer.deleteMany({
        where: { roomId },
        });

        await prisma.room.deleteMany({
        where: { id: roomId },
        });
    }

    await prisma.user.deleteMany({
        where: {
        id: {
            in: [
            ...additionalUserIds,
            ...(userId ? [userId] : []),
            ],
        },
        },
    });
    }
}, 30_000);
async function login(): Promise<string> {
  const response = await request(baseUrl)
    .post('/auth/login')
    .set('Origin', ORIGIN)
    .send({
      email: account.email,
      password: account.password,
    })
    .expect(200);

  const raw = response.headers['set-cookie'];
  const cookies = Array.isArray(raw)
    ? raw
    : raw
      ? [raw]
      : [];

  const sessionCookie = cookies.find((cookie) =>
    cookie.startsWith(`${COOKIE_NAME}=`),
  );

  if (!sessionCookie) {
    throw new Error('Session cookie is missing');
  }

  return sessionCookie.split(';')[0]!;
}
async function connect(cookie: string): Promise<ClientSocket> {
  const client = io(baseUrl, {
    transports: ['websocket'],
    extraHeaders: {
      Origin: ORIGIN,
      Cookie: cookie,
    },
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

async function createGameFixture(): Promise<void> {
  const bob = await prisma.user.create({
    data: {
      username: `presence_bob_${suffix}`,
      displayName: `Bob${suffix.slice(0, 8)}`,
      email: `presence_bob_${suffix}@example.com`,
      passwordHash: 'test-fixture-only',
    },
  });

  additionalUserIds.push(bob.id);

  const charlie = await prisma.user.create({
    data: {
      username: `presence_charlie_${suffix}`,
      displayName: `Charlie${suffix.slice(0, 8)}`,
      email: `presence_charlie_${suffix}@example.com`,
      passwordHash: 'test-fixture-only',
    },
  });

  additionalUserIds.push(charlie.id);

  const room = await prisma.room.create({
    data: {
      name: `Presence E2E ${suffix}`,
      hostId: userId,
      maxPlayers: 3,
      isPrivate: false,
    },
  });

  roomId = room.id;

  await prisma.roomPlayer.createMany({
    data: [userId, bob.id, charlie.id].map((id) => ({
      roomId,
      userId: id,
    })),
  });

  const started = await gameService.startGame({
    roomId,
    participantIds: [userId, bob.id, charlie.id],
  });

  gameId = started.gameId;
};

it('starts the real application with the dedicated test database', async () => {
  expect(databaseVerified).toBe(true);

  expect(prisma).toBeDefined();
  expect(gameService).toBeDefined();
  expect(presence).toBeDefined();

  const rows = await prisma.$queryRaw<Array<{ name: string }>>`
    SELECT current_database() AS name
  `;

  expect(rows[0]?.name).toBe(TEST_DATABASE);
});
it('registers a real test user', async () => {
  expect(userId).toEqual(expect.any(Number));

  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  expect(user?.email).toBe(account.email);
});
it('connects an authenticated Socket.IO client', async () => {
  const cookie = await login();
  const client = await connect(cookie);

  try {
    expect(client.connected).toBe(true);
    expect(client.id).toEqual(expect.any(String));
  } finally {
    client.disconnect();
    clients.delete(client);
  }
});
it('creates a real three-player game', async () => {

  const game = await prisma.game.findUnique({
    where: { id: gameId },
    include: { players: true },
  });

  expect(game).not.toBeNull();
  expect(game?.players).toHaveLength(3);
  expect(game?.roomId).toBe(roomId);
});
it('disconnects a player only after their last real socket closes', async () => {
  const cookie = await login();

  const socketA = await connect(cookie);
  const socketB = await connect(cookie);

  const socketAId = socketA.id!;
  const socketBId = socketB.id!;

  try {
    // Both authenticated sockets join Alice's game room.
    socketA.emit('room.join', { roomId });
    socketB.emit('room.join', { roomId });

    // room.join has no acknowledgement, so wait until
    // the lifecycle service has registered both sockets.
    await vi.waitFor(() => {
      expect(
        presence.isBound(socketAId, gameId, userId)
      ).toBe(true);

      expect(
        presence.isBound(socketBId, gameId, userId)
      ).toBe(true);
    }, { timeout: 5000, interval: 20 });

    // PostgreSQL considers Alice connected.
    const initiallyConnected = await prisma.gamePlayer.findUniqueOrThrow({
      where: {
        gameId_userId: { gameId, userId },
      },
    });

    expect(initiallyConnected.connectionStatus).toBe('CONNECTED');

    // Alice closes her first tab.
    socketA.disconnect();

    // Wait for the server to remove Socket A's binding.
    await vi.waitFor(() => {
      expect(
        presence.isBound(socketAId, gameId, userId)
      ).toBe(false);
    }, { timeout: 5000, interval: 20 });

    // Socket B is still tracked.
    expect(
      presence.isBound(socketBId, gameId, userId)
    ).toBe(true);

    const afterFirstDisconnect = await prisma.gamePlayer.findUniqueOrThrow({
      where: {
        gameId_userId: { gameId, userId },
      },
    });

    expect(afterFirstDisconnect.connectionStatus).toBe('CONNECTED');

    // Alice closes her final tab.
    socketB.disconnect();

    // Now the lifecycle should update PostgreSQL.
    await vi.waitFor(async () => {
      const player = await prisma.gamePlayer.findUniqueOrThrow({
        where: {
          gameId_userId: { gameId, userId },
        },
      });

      expect(player.connectionStatus).toBe('DISCONNECTED');
    }, { timeout: 5000, interval: 50 });

    expect(
      presence.hasConnectedSockets(gameId, userId),
    ).toBe(false);
  } finally {
    socketA.disconnect();
    socketB.disconnect();
    clients.delete(socketA);
    clients.delete(socketB);
  }
});
it('restores game presence when a disconnected player reconnects', async () => {
  const cookie = await login();
  const socket = await connect(cookie);
  const socketId = socket.id!;

  try {
    // First, join the existing game.
    socket.emit('room.join', { roomId });

    await vi.waitFor(() => {
      expect(presence.isBound(socketId, gameId, userId)).toBe(true);
    }, { timeout: 5000, interval: 20 });

    // Close Alice's last socket.
    socket.disconnect();

    await vi.waitFor(async () => {
      const player = await prisma.gamePlayer.findUniqueOrThrow({
        where: {
          gameId_userId: { gameId, userId },
        },
      });

      expect(player.connectionStatus).toBe('DISCONNECTED');
    }, { timeout: 5000, interval: 50 });

    // Alice opens a NEW authenticated socket.
    const newSocket = await connect(cookie);
    const newSocketId = newSocket.id!;

    try {
      newSocket.emit('room.join', { roomId });

      // Confirm that presence is restored in memory.
      await vi.waitFor(() => {
        expect(
          presence.isBound(newSocketId, gameId, userId),
        ).toBe(true);
      }, { timeout: 5000, interval: 20 });

      // Confirm that M1 restored the PostgreSQL status.
      await vi.waitFor(async () => {
        const player = await prisma.gamePlayer.findUniqueOrThrow({
          where: {
            gameId_userId: { gameId, userId },
          },
        });

        expect(player.connectionStatus).toBe('CONNECTED');
      }, { timeout: 5000, interval: 50 });
    } finally {
      newSocket.disconnect();
      clients.delete(newSocket);
    }
  } finally {
    socket.disconnect();
    clients.delete(socket);
  }
});
it('clears game presence when a player departs', async () => {
  const cookie = await login();
  const socket = await connect(cookie);
  const socketId = socket.id!;

  try {
    socket.emit('room.join', { roomId });

    await vi.waitFor(() => {
      expect(presence.isBound(socketId, gameId, userId)).toBe(true);
    }, { timeout: 5000, interval: 20 });

    const gameEvents = app.get(GameEventsService);

    await gameEvents.publish({
      name: 'game.player_updated',
      roomId,
      payload: {
        gameId,
        userId,
        participationStatus: 'DEPARTED',
      },
    });

    // M5 removes Alice's game socket bindings.
    expect(presence.isBound(socketId, gameId, userId)).toBe(false);

    // The old socket cannot regain game presence.
    await expect(
      Promise.resolve().then(() =>
        presence.bindSocket(gameId, userId, socketId),
      ),
    ).rejects.toThrow('PLAYER_NOT_ACTIVE');
  } finally {
    socket.disconnect();
    clients.delete(socket);
  }
});
it('clears all game presence when the game ends', async () => {
  const cookie = await login();
  const socket = await connect(cookie);
  const socketId = socket.id!;

  try {
    // Use another participant because Alice was marked
    // DEPARTED in the previous test.
    const otherUserId = additionalUserIds[0];

    // Establish an existing binding for that participant.
    presence.bindSocket(gameId, otherUserId, 'other-player-socket');

    // Confirm both maps contain the other participant.
    expect(
      presence.isBound('other-player-socket', gameId, otherUserId),
    ).toBe(true);

    const gameEvents = app.get(GameEventsService);

    const finalResult = {
      gameId,
      roomId,
      status: 'FINISHED' as const,
      winner: 'DETECTIVES' as const,
      reason: null,
      endedAt: new Date().toISOString(),
    };

    await gameEvents.publish({
      name: 'game.ended',
      roomId,
      payload: finalResult,
    });

    expect(
      presence.hasConnectedSockets(gameId, otherUserId),
    ).toBe(false);

    expect(
      presence.isBound('other-player-socket', gameId, otherUserId),
    ).toBe(false);

    // A delayed operation cannot create another binding.
    expect(() =>
      presence.bindSocket(gameId, otherUserId, 'late-socket'),
    ).toThrow('GAME_NOT_ACTIVE');
  } finally {
    socket.disconnect();
    clients.delete(socket);
  }
});
});