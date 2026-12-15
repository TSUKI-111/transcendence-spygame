import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Put,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { SessionAuthGuard } from './guards/session-auth.guard.js';
import { FileInterceptor } from '@nestjs/platform-express';
import { MAX_AVATAR_SIZE } from '../avatars/avatar-storage.service.js';
import type { RequestWithUser } from './types/request-with-user.type.js';
import { AuthThrottleGuard } from './guards/auth-throttle.guard.js';

type UploadedAvatar = {
  buffer: Buffer;
};

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @UseGuards(AuthThrottleGuard)
  @UseInterceptors(
    FileInterceptor('avatar', {
      limits: {
        fileSize: MAX_AVATAR_SIZE,
      },
    }),
  )
  register(@Body() dto: RegisterDto, @UploadedFile() file?: UploadedAvatar) {
    return this.authService.register(dto, file?.buffer);
  }

  @Post('login')
  @UseGuards(AuthThrottleGuard)
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = await this.authService.login(dto);

    response.cookie('__Host-spygame_session', session.token, {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
      expires: session.expiresAt,
    });

    response.setHeader('Cache-Control', 'no-store');

    return { message: 'Login successful' };
  }

  @Get('session')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  sessionStatus(@Req() req: RequestWithUser) {
    const token: unknown = req.cookies?.['__Host-spygame_session'];

    return this.authService.getSessionStatus(token);
  }

  @Get('me')
  @UseGuards(SessionAuthGuard)
  @Header('Cache-Control', 'no-store')
  me(@Req() req: RequestWithUser) {
    if (!req.user) {
      throw new UnauthorizedException('Authentication required');
    }

    return this.authService.getCurrentUser(req.user.id);
  }

  @Put('me')
  @UseGuards(SessionAuthGuard)
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(
    FileInterceptor('avatar', {
      limits: {
        fileSize: MAX_AVATAR_SIZE,
      },
    }),
  )
  updateProfile(
    @Req() req: RequestWithUser,
    @Body() dto: UpdateProfileDto,
    @UploadedFile() file?: UploadedAvatar,
  ) {
    if (!req.user) {
      throw new UnauthorizedException('Authentication required');
    }

    return this.authService.updateProfile(req.user.id, dto, file?.buffer);
  }

  @Post('logout')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async logout(
    @Req() req: RequestWithUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token: unknown = req.cookies?.['__Host-spygame_session'];

    await this.authService.logout(token);

    response.clearCookie('__Host-spygame_session', {
      httpOnly: true,
      secure: true,
      sameSite: 'strict',
      path: '/',
    });

    return { message: 'Logout successful' };
  }
}
