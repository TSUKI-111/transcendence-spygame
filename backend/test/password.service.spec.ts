import { describe, expect, it } from 'vitest';
import { PasswordService } from '../src/auth/password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('utilise Argon2id avec un sel différent pour chaque hachage', async () => {
    const password = 'Une phrase secrete pour tester';

    const firstHash = await service.hash(password);
    const secondHash = await service.hash(password);

    expect(firstHash).toMatch(/^\$argon2id\$/);
    expect(secondHash).toMatch(/^\$argon2id\$/);

    expect(firstHash).not.toBe(password);
    expect(secondHash).not.toBe(password);
    expect(firstHash).not.toBe(secondHash);

    // Format Argon2 encodé :
    // $argon2id$version$paramètres$sel$empreinte
    const firstSalt = firstHash.split('$')[4];
    const secondSalt = secondHash.split('$')[4];

    expect(firstSalt).toBeTruthy();
    expect(secondSalt).toBeTruthy();
    expect(firstSalt).not.toBe(secondSalt);

    expect(await service.verify(firstHash, password)).toBe(true);
    expect(await service.verify(secondHash, password)).toBe(true);

    expect(
      await service.verify(firstHash, 'Un mauvais mot de passe'),
    ).toBe(false);

    expect(
      await service.verify(secondHash, 'Un mauvais mot de passe'),
    ).toBe(false);
  }, 15_000);
});
