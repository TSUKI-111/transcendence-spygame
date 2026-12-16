import { describe, it, expect, vi, beforeEach } from 'vitest';

import { GameGateway } from './game.gateway.js';
import type { GameService } from './game.service.js';
import type { GamePresenceLifecycleService } from './game-presence-lifecycle.service.js';
import type {GameEvent} from './contracts/game-event.type.js';
import type { GameEventsService } from './game-events.service.js';
import type { GamePresenceService } from './game-presence.service.js';
import type { Socket, Server } from 'socket.io';
describe('GameGateway', () => {
    let gateway: GameGateway;
    let getPlayerState: ReturnType<typeof vi.fn>;
    let submitClue: ReturnType<typeof vi.fn>;
    let submitVote: ReturnType<typeof vi.fn>;
    let gameEvents: {subscribe: ReturnType<typeof vi.fn>};
    let canReceiveGameEvents: ReturnType<typeof vi.fn>;
    let gamePresence: GamePresenceService;
    let reconnect: ReturnType<typeof vi.fn>;
    let disconnect: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        getPlayerState = vi.fn();
        submitClue = vi.fn();
        submitVote = vi.fn();
        canReceiveGameEvents = vi.fn();
        reconnect = vi.fn();
        disconnect = vi.fn().mockResolvedValue(undefined);

        const lifecycle = {reconnect, disconnect} as unknown as GamePresenceLifecycleService;
        const gameService = {getPlayerState, submitClue, submitVote, canReceiveGameEvents} as unknown as GameService;
        gameEvents = {subscribe: vi.fn().mockReturnValue(vi.fn())};
        gamePresence = {bindSocket: vi.fn(), unbindSocket: vi.fn().mockReturnValue(null)} as unknown as GamePresenceService;
        gateway = new GameGateway(gameService, gameEvents as unknown as GameEventsService, gamePresence, lifecycle);
    });

    it('should return private game state to the authenticated player', async () => {
        const state = {
            gameId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b',
            role: 'DETECTIVE',
            secretWord: 'OCEAN',
        };

        reconnect.mockResolvedValue(state); 
        const client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;

        const ack = vi.fn();

        await gateway.handleGetState(
            { gameId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b' },
            client,
            ack,
        );

        expect(reconnect).toHaveBeenCalledWith(client, 'd1636ac8-350e-4488-a9f1-5ee7167dc35b', 42);
        expect(ack).toHaveBeenCalledWith({ok: true, state});
    });
    it('should reject unauthenticated users', async () => {
        const client = {
            data: {},
        } as unknown as Socket;

        const ack = vi.fn();
        await gateway.handleGetState(
            { gameId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b' },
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
    const gameId = 'd1636ac8-350e-4488-a9f1-5ee7167dc35b';

    reconnect.mockRejectedValue(
        new Error('NOT_GAME_PARTICIPANT'),
    );

    const client = {
        data: { user: { id: 42 } },
    } as unknown as Socket;

    const ack = vi.fn();

    await gateway.handleGetState(
        { gameId },
        client,
        ack,
    );

    expect(reconnect).toHaveBeenCalledWith(
        client,
        gameId,
        42,
    );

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
            gameId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b',
            roundNumber: 1,
            userId: 42,
            clue: 'Ocean',
        };
        submitClue.mockResolvedValue(acceptedClue);
        const client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;

        const ack = vi.fn();
        await gateway.handleSubmitClue({ gameId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b', clue: 'Ocean' },client,ack);

        expect(submitClue).toHaveBeenCalledWith('d1636ac8-350e-4488-a9f1-5ee7167dc35b',42,'Ocean');
        expect(ack).toHaveBeenCalledWith({ok: true,acceptedClue});
    });

    it('should reject an already submitted clue', async () => {
        submitClue.mockRejectedValue(new Error('CLUE_ALREADY_SUBMITTED'));
        const client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;

        const ack = vi.fn();
        await gateway.handleSubmitClue({ gameId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b', clue: 'Ocean' },client,ack);

        expect(submitClue).toHaveBeenCalledWith('d1636ac8-350e-4488-a9f1-5ee7167dc35b',42,'Ocean');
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
            { gameId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b', clue: 'Ocean' },client,ack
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
        await gateway.handleSubmitVote({ gameId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b', targetUserId: 99 },client,ack);

        expect(submitVote).toHaveBeenCalledWith('d1636ac8-350e-4488-a9f1-5ee7167dc35b',42,99);
        expect(ack).toHaveBeenCalledWith({ok: true});
    });

    it('should reject already submitted votes', async () => {
        submitVote.mockRejectedValue(new Error('VOTE_ALREADY_SUBMITTED'));
        const client = {
            data: { user: { id: 42 } },
        } as unknown as Socket;

        const ack = vi.fn();
        await gateway.handleSubmitVote({ gameId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b', targetUserId: 99 },client,ack);

        expect(submitVote).toHaveBeenCalledWith('d1636ac8-350e-4488-a9f1-5ee7167dc35b',42,99);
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
            { gameId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b', targetUserId: 99 },client,ack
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
            { gameId: 'd1636ac8-350e-4488-a9f1-5ee7167dc35b', targetUserId: -1 },client,ack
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
    it('delegates socket disconnection to lifecycle coordinator', async () => {
    const client = {
        id: 'socket-A',
    } as Socket;

    await gateway.handleDisconnect(client);

    expect(disconnect).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledWith('socket-A');
    });
});
