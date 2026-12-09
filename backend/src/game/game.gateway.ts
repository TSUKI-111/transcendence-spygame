
import {
  WebSocketGateway,
  MessageBody,
  SubscribeMessage,
  ConnectedSocket,
  Ack,
  OnGatewayInit,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { OnModuleDestroy } from '@nestjs/common';
import type { Server, Socket } from 'socket.io';
import { GamePresenceLifecycleService } from './game-presence-lifecycle.service.js';

import { GameService } from './game.service.js';
import { GameEventsService } from './game-events.service.js';
import { toGameActionFailure } from './game-action-error.js';
import type { GameEvent } from './contracts/game-event.type.js';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type.js';
import { GamePresenceService } from './game-presence.service.js';

@WebSocketGateway({
  cors: {
    origin: process.env.APP_ORIGIN,
    credentials: true,
  },
})
export class GameGateway implements OnGatewayInit, OnGatewayDisconnect, OnModuleDestroy {
  private unsubscribeGameEvents?: () => void;

  constructor(
    private readonly gameService: GameService,
    private readonly gameEventsService: GameEventsService,
    private readonly gamePresenceService: GamePresenceService,
    private readonly lifecycle: GamePresenceLifecycleService,
  ) {}

  afterInit(server: Server): void {
    this.unsubscribeGameEvents = this.gameEventsService.subscribe(
      event => this.handleGameEvent(server, event),
    );
  }

  onModuleDestroy(): void {
    this.unsubscribeGameEvents?.();
  }

  private async handleGameEvent(
    server: Server,
    event: GameEvent,
  ): Promise<void> {
    const sockets = await server.in(event.roomId).fetchSockets();
    const authorization = new Map<number, boolean>();

    for (const socket of sockets)
    {
      const user = socket.data.user as AuthenticatedUser | undefined;
      if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) {
        continue;}
      
        if(!authorization.has(user.id)) {
        try{
          const canReceive = await this.gameService.canReceiveGameEvents(
            event.payload.gameId,
            user.id,
          );
          authorization.set(user.id, canReceive);
        } catch (error) {
          authorization.set(user.id, false);
          console.error('Game authorization failed', error);
        }
      }
      if(authorization.get(user.id) === true){
        socket.emit(event.name, event.payload);
      }
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    try {
      await this.lifecycle.disconnect(client.id);
    } catch (error) {
      console.error('Game socket disconnect failed:', error);
    }
  }

  @SubscribeMessage('game.get_state')
  async handleGetState(
    @MessageBody() data: { gameId: string },
    @ConnectedSocket() client: Socket,
    @Ack() ack: ((response: unknown) => void) | undefined,
  ): Promise<void> {
    const user = client.data.user as AuthenticatedUser | undefined;

    if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) {
      ack?.(toGameActionFailure(new Error('UNAUTHORIZED')));
      return;
    }

    if (!data || typeof data.gameId !== 'string' || data.gameId.trim() === '') {
      ack?.(toGameActionFailure(new Error('INVALID_REQUEST')));
      return;
    }

    try {
      const state = await this.lifecycle.reconnect(client,data.gameId,user.id);
      ack?.({ ok: true, state });
    } catch (error) {
      ack?.(toGameActionFailure(error));
    }
  }

  @SubscribeMessage('game.submit_clue')
  async handleSubmitClue(
    @MessageBody() data: { gameId: string; clue: string },
    @ConnectedSocket() client: Socket,
    @Ack() ack: ((response: unknown) => void) | undefined,
  ): Promise<void> {
    const user = client.data.user as AuthenticatedUser | undefined;

    if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) {
      ack?.(toGameActionFailure(new Error('UNAUTHORIZED')));
      return;
    }

    if (
      !data ||
      typeof data.gameId !== 'string' ||
      data.gameId.trim() === '' ||
      typeof data.clue !== 'string'
    ) {
      ack?.(toGameActionFailure(new Error('INVALID_REQUEST')));
      return;
    }

    try {
      const acceptedClue = await this.gameService.submitClue(
        data.gameId,
        user.id,
        data.clue,
      );

      ack?.({ ok: true, acceptedClue });
    } catch (error) {
      ack?.(toGameActionFailure(error));
    }
  }

  @SubscribeMessage('game.submit_vote')
  async handleSubmitVote(
    @MessageBody() data: { gameId: string; targetUserId: number },
    @ConnectedSocket() client: Socket,
    @Ack() ack: ((response: unknown) => void) | undefined,
  ): Promise<void> {
    const user = client.data.user as AuthenticatedUser | undefined;

    if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) {
      ack?.(toGameActionFailure(new Error('UNAUTHORIZED')));
      return;
    }

    if (
      !data ||
      typeof data.gameId !== 'string' ||
      data.gameId.trim() === '' ||
      !Number.isSafeInteger(data.targetUserId) ||
      data.targetUserId <= 0
    ) {
      ack?.(toGameActionFailure(new Error('INVALID_VOTE_REQUEST')));
      return;
    }

    try {
      await this.gameService.submitVote(
        data.gameId,
        user.id,
        data.targetUserId,
      );

      ack?.({ ok: true });
    } catch (error) {
      ack?.(toGameActionFailure(error));
    }
  }
}
