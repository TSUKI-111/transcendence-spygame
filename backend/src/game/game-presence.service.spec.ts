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
  it('clears a terminal game without affecting other games', () => {
    const presence = new GamePresenceService();

    // Game 1 has two players, and player 42 has two sockets.
    presence.bindSocket('game-1', 42, 'socket-A');
    presence.bindSocket('game-1', 42, 'socket-B');
    presence.bindSocket('game-1', 99, 'socket-C');

    // Game 2 must remain unaffected.
    presence.bindSocket('game-2', 55, 'socket-D');

    // Game 1 ends.
    presence.clearGame('game-1');

    // All Game 1 bindings are removed.
    expect(presence.isBound('socket-A', 'game-1', 42)).toBe(false);
    expect(presence.isBound('socket-B', 'game-1', 42)).toBe(false);
    expect(presence.isBound('socket-C', 'game-1', 99)).toBe(false);

    // Game 2 is still tracked.
    expect(presence.isBound('socket-D', 'game-2', 55)).toBe(true);

    // A delayed operation cannot bind a socket to Game 1.
    expect(() =>
      presence.bindSocket('game-1', 42, 'socket-E'),
    ).toThrow('GAME_NOT_ACTIVE');

    // Repeated cleanup is safe.
    expect(() => presence.clearGame('game-1')).not.toThrow();
  });
  it('clears a departed player without affecting other players', () => {
  const presence = new GamePresenceService();

  // Alice has two sockets.
  presence.bindSocket('game-1', 42, 'alice-A');
  presence.bindSocket('game-1', 42, 'alice-B');

  // Bob is playing in the same game.
  presence.bindSocket('game-1', 55, 'bob-A');

  // Alice intentionally leaves.
  presence.clearPlayer('game-1', 42);

  // Both Alice's bindings are gone.
  expect(presence.isBound('alice-A', 'game-1', 42)).toBe(false);
  expect(presence.isBound('alice-B', 'game-1', 42)).toBe(false);

  // Bob remains connected.
  expect(presence.isBound('bob-A', 'game-1', 55)).toBe(true);

  // Alice cannot regain a binding in this game.
  expect(() =>
    presence.bindSocket('game-1', 42, 'alice-C'),
  ).toThrow('PLAYER_NOT_ACTIVE');

  // Bob can still open another connection.
  expect(
    presence.bindSocket('game-1', 55, 'bob-B'),
  ).toBe(false);

  // Repeated cleanup is safe.
  expect(() =>
    presence.clearPlayer('game-1', 42),
  ).not.toThrow();
});

it('releases departed-player records when a game ends', () => {
  const presence = new GamePresenceService();

  presence.clearPlayer('game-1', 42);
  presence.clearPlayer('game-1', 55);
  presence.clearPlayer('game-2', 77);

  presence.clearGame('game-1');

  const departedPlayers = (
    presence as unknown as {
      departedPlayers: Set<string>;
    }
  ).departedPlayers;

  expect(departedPlayers.has(JSON.stringify(['game-1', 42])))
    .toBe(false);

  expect(departedPlayers.has(JSON.stringify(['game-1', 55])))
    .toBe(false);

  expect(departedPlayers.has(JSON.stringify(['game-2', 77])))
    .toBe(true);

  // Terminal protection must remain active.
  expect(() =>
    presence.bindSocket('game-1', 42, 'late-socket'),
  ).toThrow('GAME_NOT_ACTIVE');
});
});