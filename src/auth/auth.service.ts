import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { AuthConfig, ServerConfig } from '../config/configuration';
import { type User } from '../types/user';
import { type JwtPayload, type Session } from '../types/auth';
import { LoginRequestDto } from '../session/session.dto';
import { user } from '../drizzle/schema';

type SignedPayload = JwtPayload & { ver: number };

@Injectable()
export class AuthService {
  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<ServerConfig>,
  ) {}

  async hashPassword(password: string): Promise<string> {
    const authConfig = this.configService.getOrThrow<AuthConfig>('auth');

    return argon2.hash(password, {
      type: argon2.argon2id,
      hashLength: authConfig.hashLength,
      timeCost: authConfig.timeCost,
      memoryCost: authConfig.memoryCost,
    });
  }

  verifyPassword(password: string, hash: string): Promise<boolean> {
    return argon2.verify(hash, password);
  }

  // A remembered device gets a long-lived token; the account is still
  // checked on every request
  signJwt(account: User, remember = false): string {
    const { jwt } = this.configService.getOrThrow<AuthConfig>('auth');
    return this.jwtService.sign(
      { sub: account.id, email: account.email, ver: account.tokenVersion },
      {
        expiresIn: `${remember ? jwt.rememberInterval : jwt.expirationInterval}s`,
      },
    );
  }

  verifyJwt(token: string): Promise<SignedPayload> {
    return this.jwtService.verifyAsync<SignedPayload>(token);
  }

  /** The account behind a token, if it's active and the token still counts. */
  async getActiveAccount({ sub, ver }: SignedPayload): Promise<Session | null> {
    if (ver === undefined) return null;
    const [account] = await this.db
      .select({
        id: user.id,
        email: user.email,
        active: user.active,
        tokenVersion: user.tokenVersion,
      })
      .from(user)
      .where(eq(user.id, sub));
    if (!account?.active || account.tokenVersion !== ver) return null;
    return { id: account.id, email: account.email };
  }

  async login({ email, password, remember }: LoginRequestDto): Promise<string> {
    const [account] = await this.db
      .select()
      .from(user)
      .where(eq(user.email, email));

    if (
      !account?.active ||
      !(await this.verifyPassword(password, account.password))
    ) {
      throw new UnauthorizedException(
        'The given email and password do not match',
      );
    }

    return this.signJwt(account, remember);
  }
}
