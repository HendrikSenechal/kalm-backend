import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { AuthService } from '../auth.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private authService: AuthService,
    private reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const token = this.extractTokenFromHeader(request);
    if (!token) throw new UnauthorizedException('You need to be signed in');

    let payload: Awaited<ReturnType<AuthService['verifyJwt']>>;
    try {
      payload = await this.authService.verifyJwt(token);
    } catch (err) {
      throw new UnauthorizedException(
        err instanceof Error && err.name === 'TokenExpiredError'
          ? 'Token has expired'
          : 'Invalid authentication token',
      );
    }

    // The account as it is now: a changed password or a deactivated account
    // signs every device out straight away
    const account = await this.authService.getActiveAccount(payload);
    if (!account) {
      throw new UnauthorizedException('You need to sign in again');
    }

    request.user = account;
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
