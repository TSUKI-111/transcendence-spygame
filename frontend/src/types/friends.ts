export type PublicUser = {
  id: number;
  username: string;
  displayName: string;
  avatarId: number | null;
  avatarUrl: string | null;
};

export type FriendPresence = { userId: number; online: boolean };