import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { AvatarStorageService } from './avatar-storage.service.js';
import sharp from 'sharp';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

describe('AvatarStorageService', () => {
  let service: AvatarStorageService;
  let directory: string;
  let previousPath: string | undefined;

  beforeEach(async () => {
    previousPath = process.env.AVATAR_STORAGE_PATH;
    directory = await mkdtemp(path.join(os.tmpdir(), 'avatars-'));
    process.env.AVATAR_STORAGE_PATH = directory;

    service = new AvatarStorageService();
  });

  afterEach(async () => {
    if (previousPath === undefined) {
      delete process.env.AVATAR_STORAGE_PATH;
    } else {
      process.env.AVATAR_STORAGE_PATH = previousPath;
    }

    await rm(directory, { recursive: true, force: true });
  });

  it('stores a valid PNG as WebP', async () => {
    const buffer = await sharp({
      create: {
        width: 100,
        height: 100,
        channels: 3,
        background: '#8b5cf6',
      },
    })
      .png()
      .toBuffer();

    const result = await service.save(buffer);

    expect(result.filename).toMatch(/^[0-9a-f-]{36}\.webp$/i);
    expect(result.url).toBe(`/uploads/avatars/${result.filename}`);

    const files = await readdir(directory);
    expect(files).toContain(result.filename);

    const metadata = await sharp(
      path.join(directory, result.filename),
    ).metadata();

    expect(metadata.format).toBe('webp');
    expect(metadata.width).toBe(256);
    expect(metadata.height).toBe(256);
  });

  it('rejects an empty buffer', async () => {
    await expect(service.save(Buffer.alloc(0))).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects a file larger than 2 MB', async () => {
    const buffer = Buffer.alloc(2 * 1024 * 1024 + 1);

    await expect(service.save(buffer)).rejects.toThrow(BadRequestException);
  });

  it('rejects invalid image content', async () => {
    const buffer = Buffer.from('This is not an image');

    await expect(service.save(buffer)).rejects.toThrow(BadRequestException);
  });

  it('rejects a PDF buffer', async () => {
    const buffer = Buffer.from('%PDF-1.7');

    await expect(service.save(buffer)).rejects.toThrow(BadRequestException);
  });

  it('does not remove a file with an invalid filename', async () => {
    await expect(service.remove('../important-file')).resolves.toBeUndefined();
  });
});
