import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { CreatedDto, RangeDto } from '../common/common.dto';
import { SaveHangoutDto } from './friend.dto';
import { FriendService } from './friend.service';

@ApiTags('Hangouts')
@ApiBearerAuth()
@Controller('hangouts')
export class HangoutController {
  constructor(private readonly friends: FriendService) {}

  @Get()
  async getAll(@CurrentUser() me: Session, @Query() { from, to }: RangeDto) {
    return { items: await this.friends.getHangouts(me.id, from, to) };
  }

  @Post()
  create(
    @CurrentUser() me: Session,
    @Body() dto: SaveHangoutDto,
  ): Promise<CreatedDto> {
    return this.friends.saveHangout(me.id, dto);
  }

  @Put(':id')
  @HttpCode(204)
  async update(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveHangoutDto,
  ): Promise<void> {
    await this.friends.saveHangout(me.id, dto, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() me: Session, @Param('id', ParseIntPipe) id: number) {
    return this.friends.removeHangout(me.id, id);
  }
}
