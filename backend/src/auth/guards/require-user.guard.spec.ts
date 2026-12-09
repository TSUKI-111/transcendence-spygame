import { describe, it, expect } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser } from '../types/authenticated-user.type.js';
import { RequireUserGuard } from './require-user.guard.js';

function createContext(user?: AuthenticatedUser): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as ExecutionContext;
}

describe('RequireUserGuard', () => {
  const guard = new RequireUserGuard();

  it('rejects a request without a user with a 401 error', () => {
    const context = createContext();

    expect(() => guard.canActivate(context)).toThrow(
      UnauthorizedException,
    );

    try {
      guard.canActivate(context);
    } catch (error) {
      expect(error).toBeInstanceOf(UnauthorizedException);
      expect((error as UnauthorizedException).getStatus()).toBe(401);
    }
  });

  it('allows a request with a user identity', () => {
    const context = createContext({ id: 7 });

    expect(guard.canActivate(context)).toBe(true);
  });
});
