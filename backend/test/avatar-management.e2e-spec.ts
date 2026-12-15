import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import sharp from 'sharp';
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
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  AvatarStorageService,
  MAX_AVATAR_SIZE,
} from '../src/avatars/avatar-storage.service.js';
import { AuthThrottleGuard } from '../src/auth/guards/auth-throttle.guard.js';

const TEST_DATABASE = 'transcendence_test';
const ORIGIN = 'https://localhost:8443';

describe('Avatar management — real API and storage', () => {
  let app: INestApplication<App> | undefined;
  let prisma: PrismaService;
  let storage: AvatarStorageService;
  let directory: string | undefined;
  let databaseVerified = false;
  let png: Buffer;

  const suffix = randomBytes(6).toString('hex');
  const password = 'A secret phrase used for testing1!';

  function makeAccount(label: string) {
    return {
      username: `av_${label}_${suffix}`,
      displayName: `${label}_${suffix}`,
      email: `av_${label}_${suffix}@example.com`,
      password,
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

    directory = await mkdtemp(
      path.join(os.tmpdir(), 'spygame-avatar-e2e-'),
    );

    vi.stubEnv('APP_ORIGIN', ORIGIN);
    vi.stubEnv('AVATAR_STORAGE_PATH', directory);

    const moduleRef = await Test.createTestingModule({
      imports: [AuthModule],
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
    storage = app.get(AvatarStorageService);

    const rows = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT current_database() AS name
    `;

    if (rows[0]?.name !== TEST_DATABASE) {
      throw new Error('The connection does not target the test database');
    }

    databaseVerified = true;

    png = await sharp({
      create: {
        width: 80,
        height: 120,
        channels: 3,
        background: '#8b5cf6',
      },
    })
      .png()
      .toBuffer();
  }, 30_000);

  afterAll(async () => {
    vi.restoreAllMocks();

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
        try {
          if (directory) {
            await rm(directory, { recursive: true, force: true });
          }
        } finally {
          vi.unstubAllEnvs();
        }
      }
    }
  }, 30_000);

  it('validates uploads, preserves profiles and safely replaces avatars', async () => {
    if (!app || !databaseVerified || !directory) {
      throw new Error('Test application or storage is not initialized');
    }

    const server = app.getHttpServer();
    const testDirectory = directory;

    async function files(): Promise<string[]> {
      return (await readdir(testDirectory)).sort();
    }

    function avatarFilename(url: unknown): string {
      if (typeof url !== 'string') {
        throw new Error('Missing avatar URL');
      }

      const match =
        /^\/uploads\/avatars\/([0-9a-f-]{36}\.webp)$/i.exec(url);

      if (!match) {
        throw new Error('Invalid avatar URL');
      }

      return match[1]!;
    }

    async function login(account: ReturnType<typeof makeAccount>) {
      const response = await request(server)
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
        cookie.startsWith('__Host-spygame_session='),
      );

      if (!header) {
        throw new Error('Session cookie is missing');
      }

      return header.split(';')[0]!;
    }

    async function profile(cookie: string) {
      const response = await request(server)
        .get('/auth/me')
        .set('Cookie', cookie)
        .expect(200);

      return response.body;
    }

    function update(cookie: string) {
      return request(server)
        .put('/auth/me')
        .set('Origin', ORIGIN)
        .set('Cookie', cookie);
    }

    function upload(cookie: string) {
      return update(cookie).attach('avatar', png, {
        filename: 'avatar.png',
        contentType: 'image/png',
      });
    }

    // Multipart preset values arrive as strings.
    const registeredA = await request(server)
      .post('/auth/register')
      .set('Origin', ORIGIN)
      .field('username', accountA.username)
      .field('displayName', accountA.displayName)
      .field('email', accountA.email)
      .field('password', accountA.password)
      .field('avatarId', '8')
      .expect(201);

    expect(registeredA.body.avatarId).toBe(8);
    expect(registeredA.body.avatarUrl).toBeNull();

    // Existing JSON registration remains supported.
    const registeredB = await request(server)
      .post('/auth/register')
      .set('Origin', ORIGIN)
      .send({ ...accountB, avatarId: 2 })
      .expect(201);

    const cookieA = await login(accountA);
    const cookieB = await login(accountB);

    expect(await files()).toEqual([]);

    // Anonymous requests and untrusted origins cannot upload.
    await request(server)
      .put('/auth/me')
      .set('Origin', ORIGIN)
      .attach('avatar', png, 'avatar.png')
      .expect(401);

    await request(server)
      .put('/auth/me')
      .set('Origin', 'https://external.example')
      .set('Cookie', cookieA)
      .attach('avatar', png, 'avatar.png')
      .expect(403);

    expect(await files()).toEqual([]);

    // Uploading an avatar does not require displayName.
    const uploaded = await upload(cookieA).expect(200);
    const firstFile = avatarFilename(uploaded.body.avatarUrl);

    expect(uploaded.body.displayName).toBe(accountA.displayName);
    expect(uploaded.body.avatarId).toBeNull();
    expect(await files()).toEqual([firstFile]);

    const metadata = await sharp(
      path.join(testDirectory, firstFile),
    ).metadata();

    expect(metadata.format).toBe('webp');
    expect(metadata.width).toBe(256);
    expect(metadata.height).toBe(256);

    // A name-only update preserves the custom avatar.
    const renamed = await update(cookieA)
      .send({ displayName: `Renamed_${suffix}` })
      .expect(200);

    expect(renamed.body.avatarUrl).toBe(uploaded.body.avatarUrl);
    expect(renamed.body.avatarId).toBeNull();
    expect(await files()).toEqual([firstFile]);

    // Invalid fields must not change the existing profile or image.
    const beforeInvalid = await profile(cookieA);

    for (const body of [
      {},
      { avatarId: null },
      { avatarId: 0 },
      { avatarId: 9 },
      { avatarId: 1.5 },
      { avatarId: '01' },
      { avatarId: '' },
      { avatarId: true },
      { avatarUrl: 'https://external.example/avatar.png' },
      { avatarId: 1, userId: registeredB.body.id },
      { displayName: null },
    ]) {
      await update(cookieA).send(body).expect(400);
      expect(await profile(cookieA)).toEqual(beforeInvalid);
    }

    await update(cookieA)
      .attach('avatar', Buffer.from('not an image'), {
        filename: 'fake.png',
        contentType: 'image/png',
      })
      .expect(400);

    await update(cookieA)
      .attach('avatar', Buffer.alloc(MAX_AVATAR_SIZE + 1), {
        filename: 'large.png',
        contentType: 'image/png',
      })
      .expect(413);

    expect(await profile(cookieA)).toEqual(beforeInvalid);
    expect(await files()).toEqual([firstFile]);
    expect(await profile(cookieB)).toEqual(registeredB.body);

    // A database conflict must preserve the previous image and
    // remove the newly uploaded file.
    await update(cookieA)
      .field('displayName', accountB.displayName)
      .attach('avatar', png, 'conflicting.png')
      .expect(409);

    expect(await profile(cookieA)).toEqual(beforeInvalid);
    expect(await files()).toEqual([firstFile]);

    // Successful replacement removes the previous custom file.
    const replaced = await upload(cookieA).expect(200);
    const secondFile = avatarFilename(replaced.body.avatarUrl);

    expect(secondFile).not.toBe(firstFile);
    expect(await files()).toEqual([secondFile]);

    // Switching to a preset removes the custom image.
    const preset = await update(cookieA)
      .field('avatarId', '3')
      .expect(200);

    expect(preset.body.avatarId).toBe(3);
    expect(preset.body.avatarUrl).toBeNull();
    expect(preset.body.displayName).toBe(beforeInvalid.displayName);
    expect(await files()).toEqual([]);

    // Every predefined avatar remains selectable without a name update.
    for (let avatarId = 1; avatarId <= 8; avatarId += 1) {
      const selected = await update(cookieA)
        .send({ avatarId })
        .expect(200);

      expect(selected.body.avatarId).toBe(avatarId);
      expect(selected.body.avatarUrl).toBeNull();
    }

    // Returning from a custom image to preset 1 restores the default.
    await upload(cookieA).expect(200);

    await update(cookieA)
      .send({ avatarId: 1 })
      .expect(200);

    expect(await files()).toEqual([]);

    // Concurrent replacements must leave only the final referenced image.
    const replacements = await Promise.all([
      upload(cookieA),
      upload(cookieA),
    ]);

    expect(replacements.map((response) => response.status)).toEqual([
      200,
      200,
    ]);

    const finalProfile = await profile(cookieA);
    const finalFile = avatarFilename(finalProfile.avatarUrl);

    expect(
      replacements.map((response) => response.body.avatarUrl),
    ).toContain(finalProfile.avatarUrl);

    expect(await files()).toEqual([finalFile]);

    // The avatar remains associated with the account after another login.
    const newCookieA = await login(accountA);
    expect(await profile(newCookieA)).toEqual(finalProfile);

    // Cleanup failure must not report a committed update as failed.
    const removeSpy = vi
      .spyOn(storage, 'remove')
      .mockRejectedValueOnce(new Error('Simulated cleanup failure'));

    try {
      const reset = await update(cookieA)
        .send({ avatarId: 1 })
        .expect(200);

      expect(reset.body.avatarId).toBe(1);
      expect(reset.body.avatarUrl).toBeNull();
      expect(await profile(cookieA)).toEqual(reset.body);
    } finally {
      removeSpy.mockRestore();
    }

    // Simulated failure leaves the obsolete file for explicit cleanup.
    expect(await files()).toEqual([finalFile]);
    await storage.remove(finalFile);
    await storage.remove(finalFile);
    expect(await files()).toEqual([]);

    // Registration supports a custom image and gives it priority
    // over a simultaneously submitted preset.
    const registeredC = await request(server)
      .post('/auth/register')
      .set('Origin', ORIGIN)
      .field('username', accountC.username)
      .field('displayName', accountC.displayName)
      .field('email', accountC.email)
      .field('password', accountC.password)
      .field('avatarId', '1')
      .attach('avatar', png, 'registration.png')
      .expect(201);

    const registrationFile = avatarFilename(
      registeredC.body.avatarUrl,
    );

    expect(registeredC.body.avatarId).toBeNull();
    expect(await files()).toEqual([registrationFile]);

    const cookieC = await login(accountC);
    expect(await profile(cookieC)).toEqual(registeredC.body);

    // Duplicate registration must clean up its new uploaded image.
    await request(server)
      .post('/auth/register')
      .set('Origin', ORIGIN)
      .field('username', accountC.username)
      .field('displayName', accountC.displayName)
      .field('email', accountC.email)
      .field('password', accountC.password)
      .attach('avatar', png, 'duplicate.png')
      .expect(409);

    expect(await files()).toEqual([registrationFile]);
    expect(await profile(cookieC)).toEqual(registeredC.body);
  }, 30_000);
});
