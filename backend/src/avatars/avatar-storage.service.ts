import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';

export const MAX_AVATAR_SIZE = 2 * 1024 * 1024;

const ALLOWED_FORMATS = ['jpeg', 'png', 'webp'] as const;

export type StoredAvatar = {
  filename: string;
  url: string;
};

@Injectable()
export class AvatarStorageService {
  private get avatarDirectory(): string {
    return process.env.AVATAR_STORAGE_PATH ?? '/app/uploads/avatars';
  }
  async save(buffer: Buffer): Promise<StoredAvatar> {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new BadRequestException('Avatar file is empty');
    }

    if (buffer.length > MAX_AVATAR_SIZE) {
      throw new BadRequestException('Avatar must not exceed 2 MB');
    }

    try {
      const metadata = await sharp(buffer, {
        limitInputPixels: 20_000_000,
        failOn: 'error',
      }).metadata();

      if (
        !metadata.format ||
        !ALLOWED_FORMATS.includes(
          metadata.format as (typeof ALLOWED_FORMATS)[number],
        )
      ) {
        throw new BadRequestException(
          'Only JPEG, PNG and WebP images are allowed',
        );
      }

      if (!metadata.width || !metadata.height) {
        throw new BadRequestException('Invalid image dimensions');
      }

      const filename = `${randomUUID()}.webp`;
      const destination = path.join(this.avatarDirectory, filename);

      await mkdir(this.avatarDirectory, { recursive: true });

      await sharp(buffer, {
        limitInputPixels: 20_000_000,
        failOn: 'error',
      })
        .rotate()
        .resize(256, 256, {
          fit: 'cover',
          position: 'centre',
        })
        .webp({ quality: 80 })
        .toFile(destination);

      return {
        filename,
        url: `/uploads/avatars/${filename}`,
      };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      throw new BadRequestException('Invalid or corrupted avatar image');
    }
  }

  async remove(filename: string): Promise<void> {
    if (!/^[0-9a-f-]{36}\.webp$/i.test(filename)) {
      return;
    }

    const destination = path.join(this.avatarDirectory, filename);

    try {
      await unlink(destination);
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      if (error instanceof Error && error.message.includes('Input buffer')) {
        throw new BadRequestException('Invalid or corrupted avatar image');
      }

      throw new InternalServerErrorException('Could not store avatar image');
    }
  }
}
