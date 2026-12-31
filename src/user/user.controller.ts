import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { LoginResponseDto } from '../session/session.dto';
import { type Session } from '../types/auth';
import {
  ChangePasswordDto,
  ProfileDto,
  SettingsDto,
  UpdateProfileDto,
} from './user.dto';
import { UserService } from './user.service';

@ApiTags('Account')
@ApiBearerAuth()
@Controller('users/me')
export class UserController {
  constructor(private readonly users: UserService) {}

  @Get()
  get(@CurrentUser() me: Session): Promise<ProfileDto> {
    return this.users.getProfile(me.id);
  }

  @Patch()
  update(
    @CurrentUser() me: Session,
    @Body() dto: UpdateProfileDto,
  ): Promise<ProfileDto> {
    return this.users.update(me.id, dto);
  }

  @Put('settings')
  saveSettings(
    @CurrentUser() me: Session,
    @Body() dto: SettingsDto,
  ): Promise<ProfileDto> {
    return this.users.saveSettings(me.id, dto);
  }

  /** Pause mode: nothing asked, nothing counted as missed. */
  @Post('pause')
  @HttpCode(200)
  pause(@CurrentUser() me: Session): Promise<ProfileDto> {
    return this.users.setPaused(me.id, true);
  }

  @Delete('pause')
  resume(@CurrentUser() me: Session): Promise<ProfileDto> {
    return this.users.setPaused(me.id, false);
  }

  @Put('password')
  async changePassword(
    @CurrentUser() me: Session,
    @Body() dto: ChangePasswordDto,
  ): Promise<LoginResponseDto> {
    return { token: await this.users.changePassword(me.id, dto) };
  }
}
