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

import { AuthModule } from '../src/auth/auth.module.js';
import { CsrfOriginGuard } from '../src/auth/guards/csrf-origin.guard.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AuthThrottleGuard } from '../src/auth/guards/auth-throttle.guard.js';

const TEST_DATABASE = 'transcendence_test';
const ORIGIN = 'https://localhost:8443';

describe('Authentication — complete flow', () => {
  let app: INestApplication<App> | undefined;
  let prisma: PrismaService;
  let databaseVerified = false;

  const suffix = randomBytes(8).toString('hex');
  const account = {
    username: `auth_${suffix}`,
    displayName: 'Auth Test',
    email: `auth_${suffix}@example.com`,
    password: 'Une phrase secrete pour tester1!',
    avatarId: 1,
  };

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
        // Nettoyage limité au compte propre à cette exécution.
        // Ses sessions sont supprimées par la relation onDelete: Cascade.
        await prisma.user.deleteMany({
          where: {
            email: account.email,
            username: account.username,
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

  it('registers, logs in, reads the profile, logs out, and denies access', async () => {
    if (!app) {
      throw new Error('Test application is not initialized');
    }

    const server = app.getHttpServer();

    // 1. Une requête anonyme ne peut pas lire le profil.
    await request(server).get('/auth/me').expect(401);

    // 2. Inscription : seul le profil public est retourné.
    const registration = await request(server)
      .post('/auth/register')
      .set('Origin', ORIGIN)
      .send(account)
      .expect(201);

    const publicProfile = {
      id: expect.any(Number),
      username: account.username,
      displayName: account.displayName,
      avatarId: account.avatarId,
      avatarUrl: null,
    };

    expect(registration.body).toEqual(publicProfile);

    // 3. Le mot de passe est stocké sous forme de hash Argon2id.
    const storedUser = await prisma.user.findUniqueOrThrow({
      where: { email: account.email },
    });

    expect(storedUser.passwordHash).not.toBe(account.password);
    expect(storedUser.passwordHash).toMatch(/^\$argon2id\$/);

    // 4. Un mauvais mot de passe est refusé.
    await request(server)
      .post('/auth/login')
      .set('Origin', ORIGIN)
      .send({
        email: account.email,
        password: 'Un mauvais mot de passe',
      })
      .expect(401);

    // 5. Connexion avec les bons identifiants.
    const login = await request(server)
      .post('/auth/login')
      .set('Origin', ORIGIN)
      .send({
        email: account.email,
        password: account.password,
      })
      .expect(200);

    expect(login.body).toEqual({
      message: 'Login successful',
    });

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

    expect(sessionHeader).toMatch(/;\s*HttpOnly/i);
    expect(sessionHeader).toMatch(/;\s*Secure/i);
    expect(sessionHeader).toMatch(/;\s*SameSite=Strict/i);
    expect(sessionHeader).toMatch(/;\s*Path=\/(?:;|$)/i);

    // Supertest utilise HTTP ici : transmission explicite du cookie.
    const sessionCookie = sessionHeader.split(';')[0]!;

    // 6. La session permet de lire le profil.
    const profile = await request(server)
      .get('/auth/me')
      .set('Cookie', sessionCookie)
      .expect(200);

    expect(profile.body).toEqual(publicProfile);

    // 7. Modification du profil et suppression des espaces.
    const updated = await request(server)
      .put('/auth/me')
      .set('Origin', ORIGIN)
      .set('Cookie', sessionCookie)
      .send({ displayName: '  Updated Name  ' })
      .expect(200);

    expect(updated.body).toEqual({
      ...publicProfile,
      displayName: 'Updated Name',
    });

    // 8. Vérification de la persistance.
    const savedProfile = await request(server)
      .get('/auth/me')
      .set('Cookie', sessionCookie)
      .expect(200);

    expect(savedProfile.body.displayName).toBe('Updated Name');

    // 9. Déconnexion.
    await request(server)
      .post('/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', sessionCookie)
      .expect(200);

    // 10. Le même cookie ne fonctionne plus.
    await request(server)
      .get('/auth/me')
      .set('Cookie', sessionCookie)
      .expect(401);

    const remainingSessions = await prisma.session.count({
      where: {
        userId: storedUser.id,
      },
    });

    expect(remainingSessions).toBe(0);
  }, 30_000);

  it('a user can modify only their own profile', async () => {
    if (!app || !databaseVerified) {
      throw new Error('Test application or database is not initialized');
    }

    const server = app.getHttpServer();
    const testSuffix = randomBytes(8).toString('hex');

    const accountA = {
      username: `profile_a_${testSuffix}`,
      displayName: 'Profile A',
      email: `profile_a_${testSuffix}@example.com`,
      password: 'Une phrase secrete pour tester1!',
      avatarId: 1,
    };

    const accountB = {
      username: `profile_b_${testSuffix}`,
      displayName: 'Profile B',
      email: `profile_b_${testSuffix}@example.com`,
      password: 'Une phrase secrete pour tester1!',
      avatarId: 8,
    };

    async function loginAccount(credentials: {
      email: string;
      password: string;
    }): Promise<string> {
      const response = await request(server)
        .post('/auth/login')
        .set('Origin', ORIGIN)
        .send(credentials)
        .expect(200);

      const rawCookies = response.headers['set-cookie'];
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

      return sessionHeader.split(';')[0]!;
    }

    try {
      // Deux comptes distincts, créés via la vraie API.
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

      const idA = registrationA.body.id;
      const idB = registrationB.body.id;

      expect(idA).toEqual(expect.any(Number));
      expect(idB).toEqual(expect.any(Number));
      expect(idA).not.toBe(idB);

      const cookieA = await loginAccount({
        email: accountA.email,
        password: accountA.password,
      });

      const cookieB = await loginAccount({
        email: accountB.email,
        password: accountB.password,
      });

      const expectedA = {
        id: idA,
        username: accountA.username,
        displayName: 'Profile A Updated',
        avatarId: accountA.avatarId,
        avatarUrl: null,
      };

      const expectedB = {
        id: idB,
        username: accountB.username,
        displayName: accountB.displayName,
        avatarId: accountB.avatarId,
        avatarUrl: null,
      };

      // A modifie son propre profil.
      const updatedA = await request(server)
        .put('/auth/me')
        .set('Origin', ORIGIN)
        .set('Cookie', cookieA)
        .send({ displayName: '  Profile A Updated  ' })
        .expect(200);

      expect(updatedA.body).toEqual(expectedA);

      // Le profil de B reste inchangé.
      const beforeAttackB = await request(server)
        .get('/auth/me')
        .set('Cookie', cookieB)
        .expect(200);

      expect(beforeAttackB.body).toEqual(expectedB);

      // A tente de cibler B en ajoutant id ou userId.
      // Le ValidationPipe doit refuser ces champs supplémentaires.
      for (const identityField of ['id', 'userId']) {
        const rejected = await request(server)
          .put('/auth/me')
          .set('Origin', ORIGIN)
          .set('Cookie', cookieA)
          .send({
            displayName: 'Unauthorized Change',
            [identityField]: idB,
          })
          .expect(400);

        expect(rejected.body.message).toContain(
          `property ${identityField} should not exist`,
        );
      }

      // Les requêtes refusées n'ont modifié aucun des deux profils.
      const finalA = await request(server)
        .get('/auth/me')
        .set('Cookie', cookieA)
        .expect(200);

      const finalB = await request(server)
        .get('/auth/me')
        .set('Cookie', cookieB)
        .expect(200);

      expect(finalA.body).toEqual(expectedA);
      expect(finalB.body).toEqual(expectedB);
    } finally {
      // Nettoyage limité aux deux comptes de ce test.
      // Leurs sessions sont supprimées par ON DELETE CASCADE.
      await prisma.user.deleteMany({
        where: {
          OR: [
            {
              email: accountA.email,
              username: accountA.username,
            },
            {
              email: accountB.email,
              username: accountB.username,
            },
          ],
        },
      });
    }
  }, 30_000);

  it('strictly validates predefined avatars during registration', async () => {
    if (!app || !databaseVerified) {
      throw new Error('Test application or database is not initialized');
    }

    const server = app.getHttpServer();
    const testSuffix = randomBytes(8).toString('hex');
    const baseAccount = {
      username: `avatar_${testSuffix}`,
      displayName: 'Avatar Test',
      email: `avatar_${testSuffix}@example.com`,
      password: 'Une phrase secrete pour tester1!',
    };

    try {
      const withoutAvatar = await request(server)
        .post('/auth/register')
        .set('Origin', ORIGIN)
        .send(baseAccount)
        .expect(201);

      expect(withoutAvatar.body).toEqual({
        id: expect.any(Number),
        username: baseAccount.username,
        displayName: baseAccount.displayName,
        avatarId: null,
        avatarUrl: null,
      });

      const invalidValues: unknown[] = [
        null,
        '01',
        '',
        '1.5',
        'https://example.com/avatar.png',
        true,
        [],
        {},
        0,
        9,
        1.5,
      ];

      for (const [index, avatarId] of invalidValues.entries()) {
        await request(server)
          .post('/auth/register')
          .set('Origin', ORIGIN)
          .send({
            ...baseAccount,
            username: `avatar_${testSuffix}_${index}`,
            email: `avatar_${testSuffix}_${index}@example.com`,
            avatarId,
          })
          .expect((response) => {
            if (response.status !== 400) {
              throw new Error(
                `avatarId=${JSON.stringify(avatarId)} returned ${response.status}: ${JSON.stringify(response.body)}`,
              );
            }
          });
      }
    } finally {
      await prisma.user.deleteMany({
        where: {
          email: { startsWith: `avatar_${testSuffix}` },
        },
      });
    }
  }, 30_000);
  it('validates displayName during registration and updates', async () => {
    if (!app || !databaseVerified) {
      throw new Error('Test application or database is not initialized');
    }

    const server = app.getHttpServer();
    const testSuffix = randomBytes(8).toString('hex');

    // Deux noms aux limites autorisées : 3 et 20 caractères.
    const validNames = ['Abc', `Name${testSuffix}`];

    const accounts = validNames.map((displayName, index) => ({
      username: `name_${testSuffix}_${index}`,
      displayName,
      email: `name_${testSuffix}_${index}@example.com`,
      password: 'Une phrase secrete pour tester1!',
      avatarId: 1,
    }));

    const invalidBodies: Record<string, unknown>[] = [
      { displayName: 'Ab' },
      { displayName: 'A'.repeat(21) },
      { displayName: '   ' },
      { displayName: '  Ab  ' },
      { displayName: '' },
      { displayName: null },
      { displayName: 123 },
      { displayName: true },
      { displayName: [] },
      { displayName: {} },
      {}, // Champ absent.
    ];

    try {
      // Inscription : le trim doit précéder la validation de longueur.
      for (const candidate of accounts) {
        const registration = await request(server)
          .post('/auth/register')
          .set('Origin', ORIGIN)
          .send({
            ...candidate,
            displayName: `  ${candidate.displayName}  `,
          })
          .expect(201);

        expect(registration.body.displayName).toBe(candidate.displayName);

        const stored = await prisma.user.findUniqueOrThrow({
          where: { email: candidate.email },
        });

        expect(stored.displayName).toBe(candidate.displayName);
      }

      const firstAccount = accounts[0]!;

      const login = await request(server)
        .post('/auth/login')
        .set('Origin', ORIGIN)
        .send({
          email: firstAccount.email,
          password: firstAccount.password,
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

      const sessionCookie = sessionHeader.split(';')[0]!;

      // Modification : limites de 3 et 20 caractères après trim.
      for (const displayName of ['Def', `Edit${testSuffix}`]) {
        const updated = await request(server)
          .put('/auth/me')
          .set('Origin', ORIGIN)
          .set('Cookie', sessionCookie)
          .send({ displayName: `  ${displayName}  ` })
          .expect(200);

        expect(updated.body.displayName).toBe(displayName);

        const stored = await prisma.user.findUniqueOrThrow({
          where: { email: firstAccount.email },
        });

        expect(stored.displayName).toBe(displayName);
      }

      const before = await request(server)
        .get('/auth/me')
        .set('Cookie', sessionCookie)
        .expect(200);

      const invalidAccount = {
        username: `badname_${testSuffix}`,
        email: `badname_${testSuffix}@example.com`,
        password: firstAccount.password,
      };

      for (const body of invalidBodies) {
        // Inscription invalide : aucun compte ne doit être créé.
        await request(server)
          .post('/auth/register')
          .set('Origin', ORIGIN)
          .send({ ...invalidAccount, ...body })
          .expect(400);

        expect(
          await prisma.user.findUnique({
            where: { email: invalidAccount.email },
          }),
        ).toBeNull();

        // Modification invalide : le profil doit rester inchangé.
        await request(server)
          .put('/auth/me')
          .set('Origin', ORIGIN)
          .set('Cookie', sessionCookie)
          .send(body)
          .expect(400);

        const after = await request(server)
          .get('/auth/me')
          .set('Cookie', sessionCookie)
          .expect(200);

        expect(after.body).toEqual(before.body);
      }
    } finally {
      // Nettoyage limité aux comptes propres à ce test,
      // y compris un compte créé à tort en cas de régression.
      await prisma.user.deleteMany({
        where: {
          OR: [
            ...accounts.map(({ email, username }) => ({
              email,
              username,
            })),
            {
              email: `badname_${testSuffix}@example.com`,
              username: `badname_${testSuffix}`,
            },
          ],
        },
      });
    }
  }, 30_000);

  it('normalizes displayName and enforces case-insensitive uniqueness', async () => {
    if (!app || !databaseVerified) {
      throw new Error('Test application or database is not initialized');
    }

    const server = app.getHttpServer();
    const testSuffix = randomBytes(6).toString('hex');

    // 4 + 12 = 16 caractères après normalisation NFC.
    const nameA = `Éric${testSuffix}`;
    const nameB = `Autre${testSuffix}`;
    const password = 'Une phrase secrete pour tester1!';

    const accountA = {
      username: `unique_a_${testSuffix}`,
      email: `unique_a_${testSuffix}@example.com`,
      password,
      displayName: nameA,
    };

    const accountB = {
      username: `unique_b_${testSuffix}`,
      email: `unique_b_${testSuffix}@example.com`,
      password,
      displayName: nameB,
    };

    const duplicateAccount = {
      username: `unique_c_${testSuffix}`,
      email: `unique_c_${testSuffix}@example.com`,
      password,
    };

    try {
      // E + accent combinant devient É.
      // Vérifie aussi les espaces Unicode aux extrémités.
      const registrationA = await request(server)
        .post('/auth/register')
        .set('Origin', ORIGIN)
        .send({
          ...accountA,
          displayName: `\u00A0E\u0301ric${testSuffix}\uFEFF`,
        })
        .expect(201);

      expect(registrationA.body.displayName).toBe(nameA);

      const storedA = await prisma.user.findUniqueOrThrow({
        where: { email: accountA.email },
      });

      expect(storedA.displayName).toBe(nameA);
      expect(storedA.displayName.normalize('NFC')).toBe(storedA.displayName);

      await request(server)
        .post('/auth/register')
        .set('Origin', ORIGIN)
        .send(accountB)
        .expect(201);

      // Même nom exact puis variante de casse et d'encodage Unicode.
      for (const displayName of [nameA, `  e\u0301RIC${testSuffix}  `]) {
        await request(server)
          .post('/auth/register')
          .set('Origin', ORIGIN)
          .send({ ...duplicateAccount, displayName })
          .expect(409);

        expect(
          await prisma.user.findUnique({
            where: { email: duplicateAccount.email },
          }),
        ).toBeNull();
      }

      const login = await request(server)
        .post('/auth/login')
        .set('Origin', ORIGIN)
        .send({
          email: accountA.email,
          password,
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

      const sessionCookie = sessionHeader.split(';')[0]!;

      // Son propre nom reste autorisé :
      // inchangé, casse différente, puis représentation décomposée.
      for (const [input, expected] of [
        [nameA, nameA],
        [nameA.toUpperCase(), nameA.toUpperCase()],
        [`  E\u0301ric${testSuffix}  `, nameA],
      ]) {
        const updated = await request(server)
          .put('/auth/me')
          .set('Origin', ORIGIN)
          .set('Cookie', sessionCookie)
          .send({ displayName: input })
          .expect(200);

        expect(updated.body.displayName).toBe(expected);

        const stored = await prisma.user.findUniqueOrThrow({
          where: { email: accountA.email },
        });

        expect(stored.displayName).toBe(expected);
      }

      // A ne peut pas prendre le nom de B, même avec une autre casse.
      await request(server)
        .put('/auth/me')
        .set('Origin', ORIGIN)
        .set('Cookie', sessionCookie)
        .send({ displayName: `  ${nameB.toUpperCase()}  ` })
        .expect(409);

      const finalProfile = await request(server)
        .get('/auth/me')
        .set('Cookie', sessionCookie)
        .expect(200);

      expect(finalProfile.body.displayName).toBe(nameA);

      const finalA = await prisma.user.findUniqueOrThrow({
        where: { email: accountA.email },
      });
      const finalB = await prisma.user.findUniqueOrThrow({
        where: { email: accountB.email },
      });

      expect(finalA.displayName).toBe(nameA);
      expect(finalB.displayName).toBe(nameB);
    } finally {
      await prisma.user.deleteMany({
        where: {
          OR: [accountA, accountB, duplicateAccount].map(
            ({ email, username }) => ({ email, username }),
          ),
        },
      });
    }
  }, 30_000);
});
