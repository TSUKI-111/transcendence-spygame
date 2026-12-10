// Remembers which room (lobby or game page) the player is in,
// so the Play page can offer a "Rejoin" button.
// Stored per user, in this browser only.

type CurrentRoom = { roomId: string; path: string };

const key = (userId: number) => `currentRoom:${userId}`;

export function saveCurrentRoom(userId: number, roomId: string, path: string) {
  localStorage.setItem(key(userId), JSON.stringify({ roomId, path }));
}

export function getCurrentRoom(userId: number): CurrentRoom | null {
  const raw = localStorage.getItem(key(userId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CurrentRoom;
  } catch {
    localStorage.removeItem(key(userId));
    return null;
  }
}

export function clearCurrentRoom(userId: number) {
  localStorage.removeItem(key(userId));
}
