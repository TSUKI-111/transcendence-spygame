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

  @Post('requests')
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  sendRequest(
    @Req() req: RequestWithUser,
    @Body() dto: AddFriendDto,
  ) {
    return this.friendsService.sendRequest(
      this.getUserId(req),
      dto.username,
    );
  }

  @Get('requests')
  @Header('Cache-Control', 'no-store')
  listRequests(@Req() req: RequestWithUser) {
    return this.friendsService.listRequests(this.getUserId(req));
  }

  @Post('requests/:requestId/accept')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async acceptRequest(
    @Req() req: RequestWithUser,
    @Param('requestId', ParseIntPipe) requestId: number,
  ): Promise<void> {
    this.validateId(requestId);

    await this.friendsService.acceptRequest(
      this.getUserId(req),
      requestId,
    );
  }

  @Post('requests/:requestId/decline')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async declineRequest(
    @Req() req: RequestWithUser,
    @Param('requestId', ParseIntPipe) requestId: number,
  ): Promise<void> {
    this.validateId(requestId);

    await this.friendsService.declineRequest(
      this.getUserId(req),
      requestId,
    );
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() req: RequestWithUser) {
    return this.friendsService.list(this.getUserId(req));
  }

  @Delete(':userId')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  async remove(
    @Req() req: RequestWithUser,
    @Param('userId', ParseIntPipe) friendId: number,
  ): Promise<void> {
    this.validateId(friendId);

    await this.friendsService.remove(
      this.getUserId(req),
      friendId,
    );
  }

  private validateId(id: number): void {
    if (
      !Number.isSafeInteger(id) ||
      id < 1 ||
      id > 2_147_483_647
    ) {
      throw new BadRequestException('Invalid ID');
    }
  }

  private getUserId(req: RequestWithUser): number {
    if (!req.user) {
      throw new UnauthorizedException('Authentication required');
    }

    return req.user.id;
  }
}
