import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { RequireUserGuard } from './guards/require-user.guard.js';
import { SessionAuthGuard } from './guards/session-auth.guard.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';
import { WsSessionAuthService } from './ws-session-auth.service.js';
import { SessionConnectionsService } from './session-connections.service.js';
import { AvatarsModule } from '../avatars/avatars.module.js';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthThrottleGuard } from './guards/auth-throttle.guard.js';

@Module({
  imports: [
    PrismaModule,
    AvatarsModule,
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 5,
        blockDuration: 60_000,
      },
    ]),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    RequireUserGuard,
    SessionAuthGuard,
    PasswordService,
    SessionService,
    WsSessionAuthService,
    SessionConnectionsService,
    AuthThrottleGuard,
  ],
  exports: [
    RequireUserGuard,
    SessionAuthGuard,
    SessionService,
    WsSessionAuthService,
  ],
})
export class AuthModule {}
