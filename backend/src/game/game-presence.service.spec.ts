import { describe, expect, it } from 'vitest';
import { GamePresenceService } from './game-presence.service.js';

describe('GamePresenceService', () => {
  it('detects the first socket', () => {
    const presence = new GamePresenceService();

    expect(presence.bindSocket('game-1', 42, 'socket-A')).toBe(true);
    expect(presence.bindSocket('game-1', 42, 'socket-B')).toBe(false);
  });

  it('disconnects only after the last socket leaves', () => {
    const presence = new GamePresenceService();

    presence.bindSocket('game-1', 42, 'socket-A');
    presence.bindSocket('game-1', 42, 'socket-B');

    expect(presence.unbindSocket('socket-A')).toEqual({
      gameId: 'game-1',
      userId: 42,
      lastSocket: false,
    });

    expect(presence.unbindSocket('socket-B')).toEqual({
      gameId: 'game-1',
      userId: 42,
      lastSocket: true,
    });
  });

  it('ignores repeated socket removal', () => {
    const presence = new GamePresenceService();

    presence.bindSocket('game-1', 42, 'socket-A');
    presence.unbindSocket('socket-A');

    expect(presence.unbindSocket('socket-A')).toBeNull();
  });
  it('allows repeated binding of the same socket without duplication', () => {
  const presence = new GamePresenceService();

  expect(presence.bindSocket('game-1', 42, 'socket-A')).toBe(true);
  expect(presence.bindSocket('game-1', 42, 'socket-A')).toBe(false);

  expect(presence.unbindSocket('socket-A')).toEqual({
    gameId: 'game-1',
    userId: 42,
    lastSocket: true,
  });
});

it('rejects binding the same socket to another game or player', () => {
  const presence = new GamePresenceService();

  presence.bindSocket('game-1', 42, 'socket-A');

  expect(() =>
    presence.bindSocket('game-2', 42, 'socket-A'),
  ).toThrow('SOCKET_ALREADY_BOUND_TO_ANOTHER_PLAYER_OR_GAME');

  expect(() =>
    presence.bindSocket('game-1', 99, 'socket-A'),
  ).toThrow('SOCKET_ALREADY_BOUND_TO_ANOTHER_PLAYER_OR_GAME');
});
});