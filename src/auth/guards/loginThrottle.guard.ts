import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

/**
 * At most 10 sign-in attempts per 15 minutes for one email address. The app
 * is on the public internet with one account in it, so guessing its password
 * has to be slow. Kept in memory: a restart forgets it.
 */
@Injectable()
export class LoginThrottleGuard implements CanActivate {
  private readonly attempts = new Map<string, number[]>();

  canActivate(context: ExecutionContext): boolean {
    const { body } = context.switchToHttp().getRequest();
    const key = String(body?.email ?? '')
      .trim()
      .toLowerCase()
      .slice(0, 255);
    const now = Date.now();
    // Forget what's past, so made-up addresses don't pile up
    for (const [email, times] of this.attempts) {
      if (times[times.length - 1] < now - WINDOW_MS)
        this.attempts.delete(email);
    }
    const recent = (this.attempts.get(key) ?? []).filter(
      (time) => time > now - WINDOW_MS,
    );
    if (recent.length >= MAX_ATTEMPTS) {
      throw new HttpException(
        'Too many attempts. Try again in 15 minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.attempts.set(key, [...recent, now]);
    return true;
  }
}
