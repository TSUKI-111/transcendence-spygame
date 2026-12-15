import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AuthModule } from '../src/auth/auth.module.js';
import { AuthService } from '../src/auth/auth.service.js';
import { CsrfOriginGuard } from '../src/auth/guards/csrf-origin.guard.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const ORIGIN = 'https://localhost:8443';
const IP_A = '203.0.113.10';
const IP_B = '203.0.113.20';

describe('Authentication — rate limiting', () => {
  let app: NestExpressApplication | undefined;

  const auth = {
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  };

  beforeEach(async () => {
    vi.stubEnv('APP_ORIGIN', ORIGIN);

    auth.login.mockReset();
    auth.register.mockReset();
    auth.logout.mockReset();

    auth.login.mockRejectedValue(
      new UnauthorizedException('Invalid email or password'),
    );

    auth.register.mockResolvedValue({
      id: 123,
      username: 'rate_test',
      displayName: 'Rate Test',
      avatarId: 1,
      avatarUrl: null,
    });

    auth.logout.mockResolvedValue(undefined);

    const moduleRef = await Test.createTestingModule({
      imports: [AuthModule],
      providers: [
        {
          provide: APP_GUARD,
          useClass: CsrfOriginGuard,
        },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(AuthService)
      .useValue(auth)
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();

    // Simulate headers supplied by the trusted reverse proxy.
    // Nginx header replacement is verified separately through HTTPS.
    app.set('trust proxy', 1);

    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();
  });

  afterEach(async () => {
    try {
      await app?.close();
    } finally {
      app = undefined;
      vi.useRealTimers();
      vi.unstubAllEnvs();
    }
  });

  function post(
    path: string,
    body: Record<string, unknown> = {},
    ip = IP_A,
  ) {
    if (!app) {
      throw new Error('Test application is not initialized');
    }

    return request(app.getHttpServer())
      .post(path)
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', ip)
      .send(body);
  }

  it('blocks the sixth login before calling the authentication service', async () => {
    const credentials = {
      email: 'rate@example.com',
      password: 'An incorrect password for testing',
    };

    for (let attempt = 0; attempt < 5; attempt++) {
      await post('/auth/login', credentials).expect(401);
    }

    const blocked = await post('/auth/login', credentials).expect(429);

    expect(auth.login).toHaveBeenCalledTimes(5);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts successful registrations and blocks the sixth request', async () => {
    const account = {
      username: 'rate_test',
      displayName: 'Rate Test',
      email: 'rate@example.com',
      password: 'A secure password for testing1!',
      avatarId: 1,
    };

    for (let attempt = 0; attempt < 5; attempt++) {
      await post('/auth/register', account).expect(201);
    }

    await post('/auth/register', account).expect(429);

    expect(auth.register).toHaveBeenCalledTimes(5);
  });

  it('keeps login and registration counters separate', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await post('/auth/login').expect(400);
    }

    await post('/auth/login').expect(429);

    for (let attempt = 0; attempt < 5; attempt++) {
      await post('/auth/register').expect(400);
    }

    await post('/auth/register').expect(429);

    // Invalid bodies never reach the business service.
    expect(auth.login).not.toHaveBeenCalled();
    expect(auth.register).not.toHaveBeenCalled();
  });

  it('keeps counters separate for client IPs supplied by the proxy', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await post('/auth/login', {}, IP_A).expect(400);
    }

    await post('/auth/login', {}, IP_A).expect(429);

    for (let attempt = 0; attempt < 5; attempt++) {
      await post('/auth/login', {}, IP_B).expect(400);
    }

    await post('/auth/login', {}, IP_B).expect(429);
  });

  it('allows requests again after the blocking duration', async () => {
    // Keep networking and nextTick real; advance only the clock
    // and timeout functions used by the throttler storage.
    vi.useFakeTimers({
      toFake: ['Date', 'setTimeout', 'clearTimeout'],
    });

    for (let attempt = 0; attempt < 5; attempt++) {
      await post('/auth/login').expect(400);
    }

    await post('/auth/login').expect(429);

    await vi.advanceTimersByTimeAsync(60_001);

    await post('/auth/login').expect(400);
  });

  it('does not apply the login limit to logout or profile access', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      await post('/auth/login').expect(400);
    }

    await post('/auth/login').expect(429);

    for (let attempt = 0; attempt < 6; attempt++) {
      await post('/auth/logout').expect(200);
    }

    expect(auth.logout).toHaveBeenCalledTimes(6);

    if (!app) {
      throw new Error('Test application is not initialized');
    }

    // Profile access remains protected by the session guard.
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('X-Forwarded-For', IP_A)
      .expect(401);
  });
});