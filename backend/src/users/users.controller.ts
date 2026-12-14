import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard.js';
import { UsersService } from './users.service.js';
import type { UserProfileResponse } from './users.service.js';

@Controller('users')
@UseGuards(SessionAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  getProfile(
    @Param('id', ParseIntPipe) userId: number,
  ): Promise<UserProfileResponse> {
    if (
      !Number.isSafeInteger(userId) ||
      userId < 1 ||
      userId > 2_147_483_647
    ) {
      throw new BadRequestException('Invalid user ID');
    }

    return this.usersService.getProfile(userId);
  }
}