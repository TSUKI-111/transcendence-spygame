import type { PublicUser } from './public-user.type.js';

type PublicUserSource = {
  id: number;
  username: string;
  displayName: string;
  avatarId: number | null;
  avatarUrl: string | null;
};

export function toPublicUser(user: PublicUserSource): PublicUser {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarId: user.avatarId,
    avatarUrl: user.avatarUrl ?? null,
  };
}
