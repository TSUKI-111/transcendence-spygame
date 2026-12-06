import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { GameModule } from '../game/game.module.js';

import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';
import { RoomEventsPublisher } from './events/room-events.publisher.js';
import { RoomGateway } from './room.gateway.js';
import { ChatService } from './chat/chat.service.js';
import { ChatGateway } from './chat/chat.gateway.js';
import { SocketServerRef } from './socket-server-ref.service.js';
import { RoomGamePresenceListener } from './room-game-presence.listener.js';

@Module({
  imports: [AuthModule, GameModule],
  controllers: [RoomsController],
  providers: [
    RoomsService,
    RoomEventsPublisher,
    RoomGateway,
    ChatService,
    ChatGateway,
    SocketServerRef,
    RoomGamePresenceListener,
  ],
  exports: [RoomsService],
})
export class RoomsModule {}
