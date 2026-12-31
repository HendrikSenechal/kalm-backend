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
import { SaveJournalDto } from './journal.dto';
import { JournalService } from './journal.service';

@ApiTags('Journal')
@ApiBearerAuth()
@Controller('journal')
export class JournalController {
  constructor(private readonly journal: JournalService) {}

  @Get()
  async getAll(@CurrentUser() me: Session, @Query() { from, to }: RangeDto) {
    return { items: await this.journal.getRange(me.id, from, to) };
  }

  @Post()
  create(
    @CurrentUser() me: Session,
    @Body() dto: SaveJournalDto,
  ): Promise<CreatedDto> {
    return this.journal.create(me.id, dto);
  }

  @Put(':id')
  @HttpCode(204)
  update(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveJournalDto,
  ): Promise<void> {
    return this.journal.update(me.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.journal.remove(me.id, id);
  }
}
