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
import { SaveQuitDto, SaveQuitLogDto } from './quit.dto';
import { QuitService } from './quit.service';

@ApiTags('Letting go')
@ApiBearerAuth()
@Controller('quits')
export class QuitController {
  constructor(private readonly quits: QuitService) {}

  @Get()
  async getAll(@CurrentUser() me: Session) {
    return { items: await this.quits.getAll(me.id) };
  }

  @Get(':id')
  getOne(@CurrentUser() me: Session, @Param('id', ParseIntPipe) id: number) {
    return this.quits.getOne(me.id, id);
  }

  @Post()
  create(
    @CurrentUser() me: Session,
    @Body() dto: SaveQuitDto,
  ): Promise<CreatedDto> {
    return this.quits.create(me.id, dto);
  }

  @Put(':id')
  @HttpCode(204)
  update(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveQuitDto,
  ): Promise<void> {
    return this.quits.update(me.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.quits.remove(me.id, id);
  }

  @Post(':id/logs')
  addLog(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveQuitLogDto,
  ): Promise<CreatedDto> {
    return this.quits.addLog(me.id, id, dto);
  }

  @Put(':id/logs/:logId')
  @HttpCode(204)
  updateLog(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Param('logId', ParseIntPipe) logId: number,
    @Body() dto: SaveQuitLogDto,
  ): Promise<void> {
    return this.quits.updateLog(me.id, id, logId, dto);
  }

  @Delete(':id/logs/:logId')
  @HttpCode(204)
  removeLog(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Param('logId', ParseIntPipe) logId: number,
  ): Promise<void> {
    return this.quits.removeLog(me.id, id, logId);
  }
}
