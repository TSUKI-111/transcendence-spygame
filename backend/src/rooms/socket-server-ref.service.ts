import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

@Injectable()
export class SocketServerRef {
  private server?: Server;

  set(server: Server): void {
    this.server = server;
  }

  get(): Server | undefined {
    return this.server;
  }
}