import { Injectable } from '@nestjs/common';

@Injectable()
export class PresenceService {
  private readonly socketsByUser = new Map<number, Set<string>>();
  private readonly usersBySocket = new Map<string, number>();

  connect(userId: number, socketId: string): void {
    if (this.usersBySocket.has(socketId)) {
      return;
    }

    let sockets = this.socketsByUser.get(userId);

    if (!sockets) {
      sockets = new Set<string>();
      this.socketsByUser.set(userId, sockets);
    }

    sockets.add(socketId);
    this.usersBySocket.set(socketId, userId);
  }

  disconnect(socketId: string): void {
    const userId = this.usersBySocket.get(socketId);

    if (userId === undefined) {
      return;
    }

    this.usersBySocket.delete(socketId);

    const sockets = this.socketsByUser.get(userId);

    if (!sockets) {
      return;
    }

    sockets.delete(socketId);

    if (sockets.size === 0) {
      this.socketsByUser.delete(userId);
    }
  }

  isOnline(userId: number): boolean {
    return (this.socketsByUser.get(userId)?.size ?? 0) > 0;
  }
}