import { Injectable } from '@nestjs/common';

@Injectable()
export class GamePresenceService{
    private readonly gameSockets = new Map<string, Map<number, Set<string>>>();
    private readonly socketBindings = new Map<string, { gameId: string, userId: number }>();

    bindSocket(gameId: string, userId: number, socketId: string): boolean {
        const existing = this.socketBindings.get(socketId);
        if(existing){
            if(existing.gameId !== gameId || existing.userId !== userId){
                throw new Error('SOCKET_ALREADY_BOUND_TO_ANOTHER_PLAYER_OR_GAME');
            }
            return false;
        }
        let players = this.gameSockets.get(gameId);
        if(!players){
            players = new Map();
            this.gameSockets.set(gameId, players);
        }
        let sockets = players.get(userId);
        if(!sockets){
            sockets = new Set();
            players.set(userId, sockets);
        }
        const WasOffline = sockets.size === 0;
        sockets.add(socketId);
        this.socketBindings.set(socketId, { gameId, userId });
        return WasOffline;
    }

    unbindSocket(socketId: string): {
        gameId: string;
        userId: number;
        lastSocket: boolean;
    } | null {
        const binding = this.socketBindings.get(socketId);
        if(!binding){
            return null;
        }
        this.socketBindings.delete(socketId);
        const players = this.gameSockets.get(binding.gameId);
        const sockets = players?.get(binding.userId);
        sockets?.delete(socketId);
        const lastSocket = !sockets || sockets?.size === 0;
        if(lastSocket){
            players?.delete(binding.userId);
            if(players?.size === 0){
                this.gameSockets.delete(binding.gameId);
            }
        }
        return {
            gameId: binding.gameId,
            userId: binding.userId,
            lastSocket
        };
    }
    isBound(socketId: string, gameId: string, userId: number): boolean {
        const binding = this.socketBindings.get(socketId);

        return binding?.gameId === gameId && binding.userId === userId;
    }
}