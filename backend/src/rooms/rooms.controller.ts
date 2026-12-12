// ============================================================================
// NestJS
// ============================================================================
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

// ============================================================================

// ============================================================================
// Authentication
// ============================================================================
import { SessionAuthGuard } from '../auth/guards/session-auth.guard.js';
import type { RequestWithUser } from '../auth/types/request-with-user.type.js';

// ============================================================================
// DTOs
// ============================================================================
import { CreateRoomDto } from './dto/create-room.dto.js';
import { JoinRoomByCodeDto } from './dto/join-room.dto.js';

// ============================================================================
// Services
// ============================================================================
import { RoomsService } from './rooms.service.js';

// ============================================================================
// Controller
// ============================================================================
@UseGuards(SessionAuthGuard)
@Controller('rooms')
export class RoomsController {
  constructor(private readonly roomsService: RoomsService) {}

  // ==========================================================================
  // 1. ROOM CREATION AND QUERIES
  // ==========================================================================

  @Post()
  async create(@Body() dto: CreateRoomDto, @Req() req: RequestWithUser) {
    return this.roomsService.createRoom(dto, req.user!.id);
  }

  @Get()
  async findAll() {
    return this.roomsService.findAll();
  }

  @Get(':id')
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: RequestWithUser,
  ) {
    return this.roomsService.findOne(id, req.user!.id);
  }

  // ==========================================================================
  // 2. ROOM MEMBERSHIP
  // ==========================================================================

  @Post(':id/join')
  @HttpCode(HttpStatus.OK)
  async join(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: RequestWithUser,
  ) {
    return this.roomsService.joinRoom(id, req.user!.id);
  }

  @Post('join-by-invite')
  @HttpCode(HttpStatus.OK)
  async joinByCode(
    @Body() dtoCode: JoinRoomByCodeDto,
    @Req() req: RequestWithUser,
  ) {
    return this.roomsService.joinByInviteCode(dtoCode, req.user!.id);
  }

  @Post(':id/regenerate-invite')
  @HttpCode(HttpStatus.OK)
  async regenerateInvite(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: RequestWithUser,
  ) {
    return this.roomsService.regenerateInviteCode(id, req.user!.id);
  }

  @Post(':id/leave')
  @HttpCode(HttpStatus.OK)
  async leave(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: RequestWithUser,
  ) {
    return this.roomsService.leaveRoom(id, req.user!.id);
  }

  // ==========================================================================
  // 3. GAME OPERATIONS
  // ==========================================================================

  @Post(':id/start')
  @HttpCode(HttpStatus.OK)
  async start(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: RequestWithUser,
  ) {
    return this.roomsService.startRoom(id, req.user!.id);
  }
}
