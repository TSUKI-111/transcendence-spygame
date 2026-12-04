import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  Logger,
  type ExceptionFilter,
} from '@nestjs/common';
import { WsException } from '@nestjs/websockets';
import type { Socket } from 'socket.io';

import type { ChatErrorPayload } from '../chat.types.js';

@Catch()
export class ChatWsExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ChatWsExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const client = host.switchToWs().getClient<Socket>();

    let error: ChatErrorPayload;

    if (
      exception instanceof WsException ||
      exception instanceof BadRequestException
    ) {
      error = {
        code: 'VALIDATION_ERROR',
        message: 'Invalid message data',
      };
    } else {
      this.logger.error(
        'Unexpected error in ChatGateway',
        exception instanceof Error ? exception.stack : String(exception),
      );
      error = {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
      };
    }

    client.emit('chat.error', error);
  }
}
