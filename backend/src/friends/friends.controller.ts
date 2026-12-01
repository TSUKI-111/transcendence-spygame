import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard.js';
import type { RequestWithUser } from '../auth/types/request-with-user.type.js';
import { AddFriendDto } from './dto/add-friend.dto.js';
import { FriendsService } from './friends.service.js';

@Controller('friends')
@UseGuards(SessionAuthGuard)
export class FriendsController {
  constructor(private readonly friendsService: FriendsService) {}

  @Post()
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  add(
    @Req() req: RequestWithUser,
    @Body() dto: AddFriendDto,
  ) {
    const userId = this.getUserId(req);

    return this.friendsService.add(userId, dto.username);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() req: RequestWithUser) {
    const userId = this.getUserId(req);

    return this.friendsService.list(userId);
  }

  @Delete(':userId')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async remove(
    @Req() req: RequestWithUser,
    @Param('userId', ParseIntPipe) friendId: number,
  ): Promise<void> {
    const userId = this.getUserId(req);

    if (
      !Number.isSafeInteger(friendId) ||
      friendId < 1 ||
      friendId > 2_147_483_647
    ) {
      throw new BadRequestException('Identifiant utilisateur invalide');
    }

    await this.friendsService.remove(userId, friendId);
  }

  private getUserId(req: RequestWithUser): number {
    if (!req.user) {
      throw new UnauthorizedException('Connexion requise');
    }

    return req.user.id;
  }
}