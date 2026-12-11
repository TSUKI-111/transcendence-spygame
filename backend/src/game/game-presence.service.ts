import { Injectable } from '@nestjs/common';

@Injectable()
export class GamePresenceService{
    private readonly gameSockets = new Map<string, Map<number, Set<string>>>();
    private readonly socketBindings = new Map<string, { gameId: string, userId: number }>();
    private readonly terminalGames = new Set<string>();
    private readonly departedPlayers = new Set<string>();

    bindSocket(gameId: string, userId: number, socketId: string): boolean {
        if (this.terminalGames.has(gameId)) {
            throw new Error('GAME_NOT_ACTIVE');
        }
        if (this.departedPlayers.has(JSON.stringify([gameId, userId]))) {
        throw new Error('PLAYER_NOT_ACTIVE');
        }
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

    clearGame(gameId: string): void {
    // Remember that this game has ended.
    this.terminalGames.add(gameId);

    // Terminal protection supersedes per-player departure protection.
    // Remove only departed-player entries belonging to this game.
    for (const key of this.departedPlayers) {
        const [departedGameId] = JSON.parse(key) as [string, number];

        if (departedGameId === gameId) {
            this.departedPlayers.delete(key);
        }
    }

    const players = this.gameSockets.get(gameId);

    if (!players) {
        return;
    }

    // Remove every socket's reverse binding.
    for (const sockets of players.values()) {
        for (const socketId of sockets) {
        this.socketBindings.delete(socketId);
        }
    }

    // Remove the entire game from the presence map.
    this.gameSockets.delete(gameId);
    }


    releaseDeletedGame(gameId: string): void {
        // Called only after permanent database deletion,
        // once all tracked operations for this game have finished.

        // Release the terminal-game protection.
        this.terminalGames.delete(gameId);

        // Departed-player records are already cleared by clearGame().
        // No socket bindings should remain for this deleted game.
    }


    clearPlayer(gameId: string, userId: number): void {
    this.departedPlayers.add(JSON.stringify([gameId, userId]));
    const players = this.gameSockets.get(gameId);
    const sockets = players?.get(userId);

    if (!sockets) {
        return;
    }

    // Remove this player's reverse socket bindings.
    for (const socketId of sockets) {
        this.socketBindings.delete(socketId);
    }

    // Remove this player from the game presence map.
    players!.delete(userId);

    // Remove the empty game entry if necessary.
    if (players!.size === 0) {
        this.gameSockets.delete(gameId);
    }
    }
    hasConnectedSockets(gameId: string, userId: number): boolean {
        const players = this.gameSockets.get(gameId);
        const sockets = players?.get(userId);

        return sockets !== undefined && sockets.size > 0;
    }
    canRemainBound(socketId: string,gameId: string, userId: number): boolean {
        if (this.terminalGames.has(gameId)) {
            return false;
        }

        if (
            this.departedPlayers.has(
            JSON.stringify([gameId, userId]),
            )
        ) {
            return false;
        }

        return this.isBound(socketId, gameId, userId);
        }
}
