import a1 from "./assets/avatars/avatar-01.png";
import a2 from "./assets/avatars/avatar-02.png";
import a3 from "./assets/avatars/avatar-03.png";
import a4 from "./assets/avatars/avatar-04.png";
import a5 from "./assets/avatars/avatar-05.png";
import a6 from "./assets/avatars/avatar-06.png";
import a7 from "./assets/avatars/avatar-07.png";
import a8 from "./assets/avatars/avatar-08.png";

export const AVATARS: Record<number, string> = { 1: a1, 2: a2, 3: a3 , 4: a4, 5: a5, 6: a6, 7: a7, 8: a8,};

export function avatarSrc(id: number | null | undefined, url?: string | null): string {
  return url || (id != null && AVATARS[id]) || a1;
}