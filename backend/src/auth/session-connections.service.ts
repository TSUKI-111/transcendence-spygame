import { Injectable } from '@nestjs/common';

type SessionConnection = {
  revoked: boolean;
  disconnect: () => void;
};

@Injectable()
export class SessionConnectionsService {
  private readonly connections =
    new Map<string, Set<SessionConnection>>();

  register(tokenHash: string, disconnect: () => void) {
    const connection: SessionConnection = {
      revoked: false,
      disconnect,
    };

    let group = this.connections.get(tokenHash);

    if (!group) {
      group = new Set<SessionConnection>();
      this.connections.set(tokenHash, group);
    }

    group.add(connection);

    return {
      isRevoked: (): boolean => connection.revoked,

      release: (): void => {
        const current = this.connections.get(tokenHash);

        if (!current) {
          return;
        }

        current.delete(connection);

        if (current.size === 0) {
          this.connections.delete(tokenHash);
        }
      },
    };
  }

  revoke(tokenHash: string): void {
    const group = this.connections.get(tokenHash);

    if (!group) {
      return;
    }

    this.connections.delete(tokenHash);

    for (const connection of group) {
      connection.revoked = true;
    }

    for (const connection of group) {
      connection.disconnect();
    }
  }
}