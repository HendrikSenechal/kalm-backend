import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Query,
  Redirect,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { type Session } from '../types/auth';
import { StravaService } from './strava.service';

@ApiTags('Strava')
@ApiBearerAuth()
@Controller('strava')
export class StravaController {
  constructor(
    private readonly strava: StravaService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  status(@CurrentUser() me: Session) {
    return this.strava.status(me.id);
  }

  @Get('connect-url')
  connectUrl(@CurrentUser() me: Session) {
    return { url: this.strava.connectUrl(me.id) };
  }

  /** Where Strava sends the browser back to; on to the settings. */
  @Public()
  @Get('callback')
  @Redirect()
  async callback(@Query('code') code?: string, @Query('state') state?: string) {
    const back = `${this.config.get<string>('webappUrl')}/settings?strava=`;
    try {
      // No code: permission wasn't given
      if (!code || !state) return { url: `${back}declined` };
      await this.strava.connect(code, state);
      return { url: `${back}connected` };
    } catch {
      return { url: `${back}failed` };
    }
  }

  @Post('sync')
  @HttpCode(200)
  async sync(@CurrentUser() me: Session) {
    return { count: await this.strava.sync(me.id) };
  }

  @Delete()
  @HttpCode(204)
  disconnect(@CurrentUser() me: Session) {
    return this.strava.disconnect(me.id);
  }
}
