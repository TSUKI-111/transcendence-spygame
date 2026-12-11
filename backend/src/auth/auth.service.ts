import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toPublicUser } from '../users/public-user.mapper.js';
import type { PublicUser } from '../users/public-user.type.js';
import type { RegisterDto } from './dto/register.dto.js';
import { PasswordService } from './password.service.js';
import type { LoginDto } from './dto/login.dto.js';
import type { AuthenticatedUser } from './types/authenticated-user.type.js';
import { SessionService } from './session.service.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';
import { AvatarStorageService } from '../avatars/avatar-storage.service.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly avatarStorage: AvatarStorageService,
  ) {}

  async register(dto: RegisterDto, avatarBuffer?: Buffer): Promise<PublicUser> {
    const passwordHash = await this.passwords.hash(dto.password);

    let storedAvatar: { filename: string; url: string } | undefined;

    try {
      if (avatarBuffer) {
        storedAvatar = await this.avatarStorage.save(avatarBuffer);
      }

      const user = await this.prisma.user.create({
        data: {
          username: dto.username,
          displayName: dto.displayName.trim(),
          email: dto.email.toLowerCase(),
          passwordHash,
          avatarId: storedAvatar ? null : dto.avatarId,
          avatarUrl: storedAvatar?.url ?? null,
        },
        select: {
          id: true,
          username: true,
          displayName: true,
          avatarId: true,
          avatarUrl: true,
        },
      });

      return toPublicUser(user);
    } catch (error) {
      if (storedAvatar) {
        await this.avatarStorage.remove(storedAvatar.filename);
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
  async validateCredentials(dto: LoginDto): Promise<AuthenticatedUser> {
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

  async login(dto: LoginDto): Promise<{ token: string; expiresAt: Date }> {
    const user = await this.validateCredentials(dto);

    return this.sessions.create(user.id);
  }
  async getCurrentUser(userId: number): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        displayName: true,
        avatarId: true,
        avatarUrl: true,
      },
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
    let storedAvatar: { filename: string; url: string } | undefined;
    let databaseUpdated = false;

    try {
      if (avatarBuffer) {
        storedAvatar = await this.avatarStorage.save(avatarBuffer);
      }

      const currentUser = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { avatarUrl: true },
      });

      if (!currentUser) {
        throw new UnauthorizedException('Authentication required');
      }

      const user = await this.prisma.user.update({
        where: { id: userId },
        data: {
          displayName: dto.displayName,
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
        },
        select: {
          id: true,
          username: true,
          displayName: true,
          avatarId: true,
          avatarUrl: true,
        },
      });

      databaseUpdated = true;

      // Delete the previous custom avatar only after the DB update succeeds.
      const avatarChanged =
        storedAvatar !== undefined || dto.avatarId !== undefined;

      if (avatarChanged && currentUser.avatarUrl) {
        const oldFilename = currentUser.avatarUrl.split('/').pop();

        if (oldFilename) {
          const stillUsed = await this.prisma.user.count({
            where: { avatarUrl: currentUser.avatarUrl },
          });

          if (stillUsed === 0) {
            await this.avatarStorage.remove(oldFilename);
          }
        }
      }

      return toPublicUser(user);
    } catch (error) {
      // Never delete a new avatar if the database already references it.
      if (storedAvatar && !databaseUpdated) {
        await this.avatarStorage.remove(storedAvatar.filename);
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
}
