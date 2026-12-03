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
});