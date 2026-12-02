import { describe, it, expect, vi, beforeEach } from 'vitest';

import { GameGateway } from './game.gateway.js';
import type { GameService } from './game.service.js';
import type {GameEvent} from './contracts/game-event.type.js';
import type { GameEventsService } from './game-events.service.js';
import type { Socket, Server } from 'socket.io';
describe('GameGateway', () => {
    let gateway: GameGateway;
    let getPlayerState: ReturnType<typeof vi.fn>;
    let submitClue: ReturnType<typeof vi.fn>;
    let submitVote: ReturnType<typeof vi.fn>;
    let gameEvents: {subscribe: ReturnType<typeof vi.fn>};
    let canReceiveGameEvents: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        getPlayerState = vi.fn();
        submitClue = vi.fn();
        submitVote = vi.fn();
        canReceiveGameEvents = vi.fn();

        const gameService = {getPlayerState, submitClue, submitVote, canReceiveGameEvents} as unknown as GameService;
        gameEvents = {subscribe: vi.fn().mockReturnValue(vi.fn())};

        gateway = new GameGateway(gameService as unknown as GameService, gameEvents as unknown as GameEventsService);
    });

    it('should return private game state to the authenticated player', async () => {
        const state = {
            gameId: 'game-123',
            role: 'DETECTIVE',
            secretWord: 'OCEAN',
        };

        getPlayerState.mockResolvedValue(state);

        const client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;

        const ack = vi.fn();

        await gateway.handleGetState(
            { gameId: 'game-123' },
            client,
            ack,
        );

        expect(getPlayerState).toHaveBeenCalledWith('game-123', 42);
        expect(ack).toHaveBeenCalledWith({ok: true, state});
    });
    it('should reject unauthenticated users', async () => {
        const client = {
            data: {},
        } as unknown as Socket;

        const ack = vi.fn();
        await gateway.handleGetState(
            { gameId: 'game-123' },
            client,
            ack,
        );

        expect(getPlayerState).not.toHaveBeenCalled();
        expect(ack).toHaveBeenCalledWith({
            ok: false,
            error: {
            code: 'UNAUTHORIZED',
            message: 'Please log in again.',
            },
        });
    });
    it('should reject invalid gameID', async () => {
        const client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;

        const ack = vi.fn();
        await gateway.handleGetState(
            { gameId: 123}as unknown as { gameId: string },
            client,
            ack,
        );

        expect(getPlayerState).not.toHaveBeenCalled();
        expect(ack).toHaveBeenCalledWith({
            ok: false,
            error: {
                code: 'INVALID_REQUEST',
                message: 'Invalid request.',
            },
        });
    });
    it('should reject access to a game the player is not part of', async () => {
        const gameId = 'game-123';
        getPlayerState.mockRejectedValue(new Error('NOT_GAME_PARTICIPANT'));

        const Client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;

        const ack = vi.fn();
        await gateway.handleGetState(
            { gameId },
            Client,
            ack,
        );
        expect(getPlayerState).toHaveBeenCalledWith(gameId, 42);
        expect(ack).toHaveBeenCalledWith({
            ok: false,
            error: {
                code: 'NOT_GAME_PARTICIPANT',
                message: 'You are not part of this game.',
            },
        });
    });

    it('should accept a clue from an authenticated player', async () => {
        const acceptedClue = {
            gameId: 'game-123',
            roundNumber: 1,
            userId: 42,
            clue: 'Ocean',
        };
        submitClue.mockResolvedValue(acceptedClue);
        const client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;

        const ack = vi.fn();
        await gateway.handleSubmitClue({ gameId: 'game-123', clue: 'Ocean' },client,ack);

        expect(submitClue).toHaveBeenCalledWith('game-123',42,'Ocean');
        expect(ack).toHaveBeenCalledWith({ok: true,acceptedClue});
    });

    it('should reject an already submitted clue', async () => {
        submitClue.mockRejectedValue(new Error('CLUE_ALREADY_SUBMITTED'));
        const client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;

        const ack = vi.fn();
        await gateway.handleSubmitClue({ gameId: 'game-123', clue: 'Ocean' },client,ack);

        expect(submitClue).toHaveBeenCalledWith('game-123',42,'Ocean');
        expect(ack).toHaveBeenCalledWith({
            ok: false,
            error: {
                code: 'CLUE_ALREADY_SUBMITTED',
                message: 'You already submitted a clue this round.',
            },
        });
    });
    it('should reject clues from unauthenticated users', async () => {
        const client = {
            data: {},
        } as unknown as Socket;
        const ack = vi.fn();
        await gateway.handleSubmitClue(
            { gameId: 'game-123', clue: 'Ocean' },client,ack
        );
        expect(submitClue).not.toHaveBeenCalled();
        expect(ack).toHaveBeenCalledWith({
            ok: false,
            error: {
                code: 'UNAUTHORIZED',
                message: 'Please log in again.'
            },
        });
    });

    it('should accept a vote from an authenticated player', async () => {
        submitVote.mockResolvedValue(undefined);
        const client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;

        const ack = vi.fn();
        await gateway.handleSubmitVote({ gameId: 'game-123', targetUserId: 99 },client,ack);

        expect(submitVote).toHaveBeenCalledWith('game-123',42,99);
        expect(ack).toHaveBeenCalledWith({ok: true});
    });

    it('should reject already submitted votes', async () => {
        submitVote.mockRejectedValue(new Error('VOTE_ALREADY_SUBMITTED'));
        const client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;

        const ack = vi.fn();
        await gateway.handleSubmitVote({ gameId: 'game-123', targetUserId: 99 },client,ack);

        expect(submitVote).toHaveBeenCalledWith('game-123',42,99);
        expect(ack).toHaveBeenCalledWith({
            ok: false,
            error: {
                code: 'VOTE_ALREADY_SUBMITTED',
                message: 'You already voted this round.',
            },
        });
    });

    it('should reject votes from unauthenticated users', async () => {
        const client = {
            data: {},
        } as unknown as Socket;
        const ack = vi.fn();
        await gateway.handleSubmitVote(
            { gameId: 'game-123', targetUserId: 99 },client,ack
        );
        expect(submitVote).not.toHaveBeenCalled();
        expect(ack).toHaveBeenCalledWith({
            ok: false,
            error: {
                code: 'UNAUTHORIZED',
                message: 'Please log in again.'
            },
        });
    });

    it('should reject invalid vote requests', async () => {
        const client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;
        const ack = vi.fn();
        await gateway.handleSubmitVote(
            { gameId: 'game-123', targetUserId: -1 },client,ack
        );
        expect(submitVote).not.toHaveBeenCalled();
        expect(ack).toHaveBeenCalledWith({
            ok: false,
            error: {
                code: 'INVALID_VOTE_REQUEST',
                message: 'Invalid vote request.',
            },
        });
    });
    
    it('should subscribe to game events on initialization', () => {
        gateway.afterInit({} as Server);

        expect(gameEvents.subscribe).toHaveBeenCalledOnce();
    });

    it('should unsubscribe from game events on module destroy', () => {
        const unsubscribe = vi.fn();
        gameEvents.subscribe.mockReturnValue(unsubscribe);

        gateway.afterInit({} as Server);
        gateway.onModuleDestroy();
        expect(unsubscribe).toHaveBeenCalledOnce();
    });
    it('should broadcast only to authorized players', async () => {
        const alice = {data: {user: {id: 42}}, emit: vi.fn()};
        const bob = {data: {user: {id: 99}}, emit: vi.fn()};
        const charlie = {data: {user: {id: 100}}, emit: vi.fn()};
        const server = {in: vi.fn().mockReturnThis(), fetchSockets: vi.fn().mockResolvedValue([alice, bob, charlie])};
        canReceiveGameEvents.mockImplementation(async (gameId: string, userId: number) => userId !== 100);
        gateway.afterInit(server as unknown as Server);
        const listener = gameEvents.subscribe.mock.calls[0][0] as (event: GameEvent) => Promise<void>;
        const event: GameEvent = {
            name: "game.phase_changed",
            roomId: "room-123",
            payload: {
                gameId: "game-123",
                phase: "DISCUSSION",
                roundNumber: 1,
                phaseEndsAt: new Date().toISOString(),
            },
        };
        await listener(event);
        expect(alice.emit).toHaveBeenCalledWith(event.name, event.payload);
        expect(bob.emit).toHaveBeenCalledWith(event.name, event.payload);
        expect(charlie.emit).not.toHaveBeenCalled();
        expect(canReceiveGameEvents).toHaveBeenCalledTimes(3);
    });

    it('should authorize once for multiple sockets of the same user', async () => {
        const aliceTab1 = {data: {user: {id: 42}}, emit: vi.fn()};
        const aliceTab2 = {data: {user: {id: 42}}, emit: vi.fn()};
        const server = {in: vi.fn().mockReturnThis(), fetchSockets: vi.fn().mockResolvedValue([aliceTab1, aliceTab2])};
        canReceiveGameEvents.mockResolvedValue(true);
        gateway.afterInit(server as unknown as Server);
        const listener = gameEvents.subscribe.mock.calls[0][0] as (event: GameEvent) => Promise<void>;
        const event: GameEvent = {
            name: "game.phase_changed",
            roomId: "room-123",
            payload: {
                gameId: "game-123",
                phase: "DISCUSSION",
                roundNumber: 1,
                phaseEndsAt: new Date().toISOString(),
            },
        };
        await listener(event);
        expect(aliceTab1.emit).toHaveBeenCalledWith(event.name, event.payload);
        expect(aliceTab2.emit).toHaveBeenCalledWith(event.name, event.payload);
        expect(canReceiveGameEvents).toHaveBeenCalledTimes(1);
        expect(canReceiveGameEvents).toHaveBeenCalledWith(event.payload.gameId, 42);
    })

    it('should deny event delivery if authorization check fails', async () => {
        const alice = {data: {user: {id: 42}}, emit: vi.fn()};
        const server = {in: vi.fn().mockReturnThis(), fetchSockets: vi.fn().mockResolvedValue([alice])};
        canReceiveGameEvents.mockRejectedValue(new Error('Authorization check failed'));
        gateway.afterInit(server as unknown as Server);
        const listener = gameEvents.subscribe.mock.calls[0][0] as (event: GameEvent) => Promise<void>;
        const event: GameEvent = {
            name: "game.phase_changed",
            roomId: "room-123",
            payload: {
                gameId: "game-123",
                phase: "DISCUSSION",
                roundNumber: 1,
                phaseEndsAt: new Date().toISOString(),
            },
        };
        await listener(event);
        expect(alice.emit).not.toHaveBeenCalled();
        expect(canReceiveGameEvents).toHaveBeenCalledWith(event.payload.gameId, 42);
    })

    it('should skip unauthenticated sockets', async () => {
        const unauthenticatedSocket = {data: {}, emit: vi.fn()};
        const server = {in: vi.fn().mockReturnThis(), fetchSockets: vi.fn().mockResolvedValue([unauthenticatedSocket])};
        gateway.afterInit(server as unknown as Server);
        const listener = gameEvents.subscribe.mock.calls[0][0] as (event: GameEvent) => Promise<void>;
        const event: GameEvent = {
            name: "game.phase_changed",
            roomId: "room-123",
            payload: {
                gameId: "game-123",
                phase: "DISCUSSION",
                roundNumber: 1,
                phaseEndsAt: new Date().toISOString(),
            },
        };
        await listener(event);
        expect(canReceiveGameEvents).not.toHaveBeenCalled();
        expect(unauthenticatedSocket.emit).not.toHaveBeenCalled();
    })
});
