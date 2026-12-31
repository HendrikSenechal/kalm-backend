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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { CreatedDto } from '../common/common.dto';
import { SaveGuideEntryDto, UseGuideEntryDto } from './guide.dto';
import { GuideService } from './guide.service';

@ApiTags('Guide book')
@ApiBearerAuth()
@Controller('guide')
export class GuideController {
  constructor(private readonly guide: GuideService) {}

  @Get()
  async getAll(@CurrentUser() me: Session) {
    return { items: await this.guide.getAll(me.id) };
  }

  @Post()
  create(
    @CurrentUser() me: Session,
    @Body() dto: SaveGuideEntryDto,
  ): Promise<CreatedDto> {
    return this.guide.create(me.id, dto);
  }

  @Put(':id')
  @HttpCode(204)
  update(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveGuideEntryDto,
  ): Promise<void> {
    return this.guide.update(me.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.guide.remove(me.id, id);
  }

  /** Used it: how much it helped, 1 to 5. */
  @Post(':id/uses')
  @HttpCode(204)
  async use(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UseGuideEntryDto,
  ): Promise<void> {
    await this.guide.use(me.id, id, dto);
  }
}
