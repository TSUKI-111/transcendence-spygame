export type PublicUser = {
  id: number;
  username: string;
  displayName: string;
  avatarId: number | null;
  avatarUrl: string | null;
};

export type FriendPresence = { userId: number; online: boolean };


export type FriendRequest = {
  id: number;
  status: string;
  createdAt: string;
  requester: PublicUser;
  recipient: PublicUser;
};

export type FriendRequests = {
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
};