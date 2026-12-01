import { WebSocketGateway, MessageBody, SubscribeMessage, ConnectedSocket, Ack, } from '@nestjs/websockets';
import { GameService } from './game.service.js';
import type { Socket } from 'socket.io';
import type { AuthenticatedUser } from '../auth/types/authenticated-user.type.js';
import { toGameActionFailure } from './game-action-error.js';


@WebSocketGateway({
    cors:{
        origin: process.env.APP_ORIGIN,
        credentials: true,
    },
})
export class GameGateway {
    constructor(private readonly gameService: GameService) {}
    @SubscribeMessage('game.get_state')
    async handleGetState(@MessageBody() data: { gameId: string }, @ConnectedSocket() client: Socket, @Ack() ack: ((response: unknown) => void) | undefined): Promise<void>
    {
        const user = client.data.user as AuthenticatedUser | undefined;
        if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) {
            ack?.(toGameActionFailure(new Error('UNAUTHORIZED')));
            return;
        }
        if(!data || typeof data.gameId !== 'string' || data.gameId.trim() === '') {
            ack?.(toGameActionFailure(new Error('INVALID_REQUEST')));
            return;
        }
        try{
            const state = await this.gameService.getPlayerState(data.gameId, user.id);
            ack?.({ ok: true, state });
            return;
        }
        catch(error){
            ack?.(toGameActionFailure(error));
            return;
        }
    }
    @SubscribeMessage('game.submit_clue')
    async handleSubmitClue(@MessageBody() data: {gameId: string; clue: string}, @ConnectedSocket() client: Socket, @Ack() ack: ((response: unknown) => void) | undefined) : Promise<void>
    {
        const user = client.data.user as AuthenticatedUser | undefined;
        if(!user || !Number.isSafeInteger(user.id) || user.id <= 0) {
            ack?.(toGameActionFailure(new Error('UNAUTHORIZED')));
            return;
        }
        if(!data || typeof data.gameId !== 'string' || data.gameId.trim() === '' || typeof data.clue !== 'string') {
            ack?.(toGameActionFailure(new Error('INVALID_REQUEST')));
            return;
        }
        try
        {
            const acceptedClue = await this.gameService.submitClue(data.gameId, user.id, data.clue);
            ack?.({ ok: true, acceptedClue });
            return;
        }
        catch(error)
        {
            ack?.(toGameActionFailure(error));
            return;
        }
    }

    @SubscribeMessage('game.submit_vote')
    async handleSubmitVote(@MessageBody() data: {gameId: string; targetUserId: number},
    @ConnectedSocket() client: Socket,
    @Ack() ack: ((response: unknown) => void) | undefined) : Promise<void>
    {
        const user = client.data.user as AuthenticatedUser | undefined;
        if(!user || !Number.isSafeInteger(user.id) || user.id <= 0) {
            ack?.(toGameActionFailure(new Error('UNAUTHORIZED')));
            return;
        }
        if(!data || typeof data.gameId !== 'string' || data.gameId.trim() === '' || !Number.isSafeInteger(data.targetUserId) || data.targetUserId <= 0) {
            ack?.(toGameActionFailure(new Error('INVALID_VOTE_REQUEST')));
            return;
        }
        try
        {
            await this.gameService.submitVote(data.gameId, user.id, data.targetUserId);
            ack?.({ ok: true });
            return;
        }
        catch(error)
        {
            ack?.(toGameActionFailure(error));
            return;
        }
    }
}
