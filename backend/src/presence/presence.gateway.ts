import { WebSocketGateway } from '@nestjs/websockets';
import type {
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import type { Socket } from 'socket.io';
import { PresenceService } from './presence.service.js';

@WebSocketGateway({
  cors: {
    origin: process.env.APP_ORIGIN,
    credentials: true,
  },
})
export class PresenceGateway
  implements OnGatewayConnection<Socket>, OnGatewayDisconnect<Socket>
{
  constructor(private readonly presence: PresenceService) {}

  handleConnection(client: Socket): void {
    const user = (
      client.data as { user?: { id?: unknown } }
    ).user;

    const userId = user?.id;

    if (
      typeof userId !== 'number' ||
      !Number.isSafeInteger(userId) ||
      userId <= 0
    ) {
      client.disconnect(true);
      return;
    }

    this.presence.connect(userId, client.id);
  }

  handleDisconnect(client: Socket): void {
    this.presence.disconnect(client.id);
  }
}