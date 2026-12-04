import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Socket } from 'socket.io';
import { SessionService } from './session.service.js';
import { SessionConnectionsService } from './session-connections.service.js';

const COOKIE_NAME = '__Host-spygame_session';
const TOKEN_PATTERN = /^[0-9a-f]{64}$/;

@Injectable()
export class WsSessionAuthService {
  private readonly trustedOrigin: string;

  constructor(
    private readonly sessions: SessionService,
    private readonly connections: SessionConnectionsService,
  ) {
    const origin = process.env.APP_ORIGIN;

    if (!origin) {
      throw new Error('APP_ORIGIN doit être définie');
    }

    const parsed = new URL(origin);

    if (parsed.protocol !== 'https:' || parsed.origin !== origin) {
      throw new Error(
        'APP_ORIGIN doit être une origine HTTPS sans chemin ni slash final',
      );
    }

    this.trustedOrigin = origin;
  }

    async authenticate(socket: Socket): Promise<void> {
    delete socket.data.user;

    if (socket.handshake.headers.origin !== this.trustedOrigin) {
      throw new Error('Origine de la connexion refusée');
    }

    const token = this.readSessionCookie(
      socket.handshake.headers.cookie,
    );

    if (!token || !TOKEN_PATTERN.test(token)) {
      throw new Error('Session absente ou invalide');
    }

    const tokenHash = createHash('sha256')
      .update(token)
      .digest('hex');

    let expiryTimer: ReturnType<typeof setTimeout> | undefined;

    const disconnect = (): void => {
      delete socket.data.user;

      socket.disconnect(true);

      if (socket.conn.readyState !== 'closed') {
        socket.conn.close();
      }
    };

    const registration = this.connections.register(
      tokenHash,
      disconnect,
    );

    const cleanup = (): void => {
      if (expiryTimer !== undefined) {
        clearTimeout(expiryTimer);
        expiryTimer = undefined;
      }

      registration.release();
      socket.off('disconnect', cleanup);
      socket.conn.off('close', cleanup);
    };

    socket.once('disconnect', cleanup);
    socket.conn.once('close', cleanup);

    try {
      const session = await this.sessions.validateWithExpiry(token);

      if (
        !session ||
        registration.isRevoked() ||
        socket.conn.readyState !== 'open'
      ) {
        throw new Error('Session invalide ou expirée');
      }

      const expiresAt = session.expiresAt.getTime();

      if (expiresAt <= Date.now()) {
        throw new Error('Session invalide ou expirée');
      }

      socket.data.user = session.user;

      const checkExpiry = (): void => {
        const remaining = expiresAt - Date.now();

        if (remaining <= 0) {
          cleanup();
          disconnect();
          return;
        }

        // Limite compatible avec les délais des timers Node.js.
        expiryTimer = setTimeout(
          checkExpiry,
          Math.min(remaining, 2_147_483_647),
        );

        expiryTimer.unref();
      };

      checkExpiry();
    } catch (error) {
      cleanup();
      delete socket.data.user;
      throw error;
    }
  }

  private readSessionCookie(header: string | undefined): string | null {
    if (!header) {
      return null;
    }

    const values: string[] = [];

    for (const part of header.split(';')) {
      const separator = part.indexOf('=');

      if (separator === -1) {
        continue;
      }

      const name = part.slice(0, separator).trim();

      if (name === COOKIE_NAME) {
        values.push(part.slice(separator + 1).trim());
      }
    }

    return values.length === 1 ? values[0]! : null;
  }
}