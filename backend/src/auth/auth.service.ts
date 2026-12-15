import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AvatarStorageService } from '../avatars/avatar-storage.service.js';
import type { StoredAvatar } from '../avatars/avatar-storage.service.js';
import { toPublicUser } from '../users/public-user.mapper.js';
import type { PublicUser } from '../users/public-user.type.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import type { AuthenticatedUser } from './types/authenticated-user.type.js';

const PUBLIC_USER_SELECT = {
  id: true,
  username: true,
  displayName: true,
  avatarId: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly avatarStorage: AvatarStorageService,
  ) {}

  async register(
    dto: RegisterDto,
    avatarBuffer?: Buffer,
  ): Promise<PublicUser> {
    const passwordHash = await this.passwords.hash(dto.password);

    let storedAvatar: StoredAvatar | undefined;
    let databaseUpdated = false;

    try {
      if (avatarBuffer !== undefined) {
        storedAvatar = await this.avatarStorage.save(avatarBuffer);
      }

      const user = await this.prisma.user.create({
        data: {
          username: dto.username,
          displayName: dto.displayName.normalize('NFC').trim(),
          email: dto.email.toLowerCase(),
          passwordHash,
          avatarId: storedAvatar ? null : dto.avatarId,
          avatarUrl: storedAvatar?.url ?? null,
        },
        select: PUBLIC_USER_SELECT,
      });

      databaseUpdated = true;

      return toPublicUser(user);
    } catch (error) {
      // Remove the uploaded file only if the user was not persisted.
      if (storedAvatar && !databaseUpdated) {
        await this.removeAvatarSafely(storedAvatar.filename);
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Username, email or display name already in use',
        );
      }

      throw error;
    }
  }

  async validateCredentials(
    dto: LoginDto,
  ): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: {
        email: dto.email.toLowerCase(),
      },
      select: {
        id: true,
        passwordHash: true,
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isValid = await this.passwords.verify(
      user.passwordHash,
      dto.password,
    );

    if (!isValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return { id: user.id };
  }

  async login(
    dto: LoginDto,
  ): Promise<{ token: string; expiresAt: Date }> {
    const user = await this.validateCredentials(dto);

    return this.sessions.create(user.id);
  }

  async getSessionStatus(
    token: unknown,
      ): Promise<{ user: PublicUser | null }> {
    if (typeof token !== 'string') {
      return { user: null };
    }

    const identity = await this.sessions.validate(token);

    if (!identity) {
      return { user: null };
    }

    const user = await this.prisma.user.findUnique({
      where: { id: identity.id },
      select: PUBLIC_USER_SELECT,
    });

    return {
      user: user ? toPublicUser(user) : null,
    };
  }

  async getCurrentUser(userId: number): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PUBLIC_USER_SELECT,
    });

    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }

    return toPublicUser(user);
  }

  async logout(token: unknown): Promise<void> {
    if (typeof token === 'string') {
      await this.sessions.revoke(token);
    }
  }

  async updateProfile(
    userId: number,
    dto: UpdateProfileDto,
    avatarBuffer?: Buffer,
  ): Promise<PublicUser> {
    if (
      dto.displayName === undefined &&
      dto.avatarId === undefined &&
      avatarBuffer === undefined
    ) {
      throw new BadRequestException(
        'Provide a display name, a preset avatar or an avatar file',
      );
    }

    let storedAvatar: StoredAvatar | undefined;
    let databaseUpdated = false;

    try {
      if (avatarBuffer !== undefined) {
        storedAvatar = await this.avatarStorage.save(avatarBuffer);
      }

      const avatarChanged =
        storedAvatar !== undefined || dto.avatarId !== undefined;

      const data: Prisma.UserUpdateInput = {
        ...(dto.displayName !== undefined
          ? {
              displayName: dto.displayName.normalize('NFC').trim(),
            }
          : {}),
        ...(storedAvatar
          ? {
              avatarId: null,
              avatarUrl: storedAvatar.url,
            }
          : dto.avatarId !== undefined
            ? {
                avatarId: dto.avatarId,
                avatarUrl: null,
              }
            : {}),
      };

      const result = await this.prisma.$transaction(async (tx) => {
        // Serialize concurrent profile updates for this user.
        // The previous avatar is read after acquiring the row lock.
        const rows = await tx.$queryRaw<
          Array<{ avatarUrl: string | null }>
        >`
          SELECT "avatarUrl"
          FROM "users"
          WHERE "id" = ${userId}
          FOR UPDATE
        `;

        const currentUser = rows[0];

        if (!currentUser) {
          throw new UnauthorizedException('Authentication required');
        }

        const user = await tx.user.update({
          where: { id: userId },
          data,
          select: PUBLIC_USER_SELECT,
        });

        return {
          user,
          previousAvatarUrl: currentUser.avatarUrl,
        };
      });

      databaseUpdated = true;

      // Remove the previous custom image only after the transaction commits.
      if (
        avatarChanged &&
        result.previousAvatarUrl &&
        result.previousAvatarUrl !== result.user.avatarUrl
      ) {
        const match = /^\/uploads\/avatars\/([0-9a-f-]+\.webp)$/i.exec(
          result.previousAvatarUrl,
        );

        if (match) {
          await this.removeAvatarSafely(match[1]!);
        }
      }

      return toPublicUser(result.user);
    } catch (error) {
      // Never delete a file that the committed profile references.
      if (storedAvatar && !databaseUpdated) {
        await this.removeAvatarSafely(storedAvatar.filename);
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException('Display name already in use');
        }

        if (error.code === 'P2025') {
          throw new UnauthorizedException('Authentication required');
        }
      }

      throw error;
    }
  }

  private async removeAvatarSafely(filename: string): Promise<void> {
    try {
      await this.avatarStorage.remove(filename);
    } catch {
      // Cleanup failure must not hide the original error or make
      // an already committed profile update appear unsuccessful.
      this.logger.warn(
        `Avatar cleanup failed for ${filename}; manual cleanup may be required`,
      );
    }
  }
}