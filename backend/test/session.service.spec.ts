import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionService } from '../src/auth/session.service.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import type { SessionConnectionsService } from '../src/auth/session-connections.service.js';

function setup() {
  const deleteMany = vi.fn().mockResolvedValue({ count: 2 });
  const create = vi.fn().mockResolvedValue({});

  const prisma = {
    session: {
      deleteMany,
      create,
    },
  } as unknown as PrismaService;

  const revoke = vi.fn();
  const connections = {
    revoke,
  } as unknown as SessionConnectionsService;

  return {
    service: new SessionService(prisma, connections),
    deleteMany,
    create,
    revoke,
  };
}

describe('SessionService — expired session cleanup', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('deletes only sessions expired at the cleanup cutoff', async () => {
    vi.useFakeTimers();
    const now = new Date('2026-12-14T12:00:00.000Z');
    vi.setSystemTime(now);

    const { service, deleteMany, create, revoke } = setup();

    await service.create(42);

    expect(deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: {
        expiresAt: {
          lte: now,
        },
      },
    });

    expect(create).toHaveBeenCalledTimes(1);
    expect(deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      create.mock.invocationCallOrder[0]!,
    );

    // Cleanup must not revoke unrelated active socket connections.
    expect(revoke).not.toHaveBeenCalled();
  });

  it('creates a 24-hour session and stores only the token hash', async () => {
    vi.useFakeTimers();
    const now = new Date('2026-12-14T12:00:00.000Z');
    vi.setSystemTime(now);

    const { service, deleteMany, create } = setup();
    deleteMany.mockResolvedValueOnce({ count: 0 });

    const result = await service.create(42);

    expect(result.token).toMatch(/^[0-9a-f]{64}$/);
    expect(result.expiresAt).toEqual(
      new Date('2026-12-15T12:00:00.000Z'),
    );

    const expectedHash = createHash('sha256')
      .update(result.token)
      .digest('hex');

    expect(create).toHaveBeenCalledExactlyOnceWith({
      data: {
        userId: 42,
        tokenHash: expectedHash,
        expiresAt: result.expiresAt,
      },
    });

    expect(expectedHash).not.toBe(result.token);
  });

  it('does not create a session when cleanup fails', async () => {
    const { service, deleteMany, create } = setup();
    const failure = new Error('Database unavailable');

    deleteMany.mockRejectedValueOnce(failure);

    await expect(service.create(42)).rejects.toBe(failure);

    expect(create).not.toHaveBeenCalled();
  });
});