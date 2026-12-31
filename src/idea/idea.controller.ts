import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  type PipeTransform,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { type ListKey } from '../common/enums';
import { CreatedDto } from '../common/common.dto';
import { SaveIdeaDto, SaveListDto } from './idea.dto';
import { IdeaService, isListKey } from './idea.service';

const listKey: PipeTransform<string, ListKey> = {
  transform(value) {
    if (!isListKey(value)) throw new BadRequestException('No such list');
    return value;
  },
};
const List = () => Param('list', listKey);

@ApiTags('Notes')
@ApiBearerAuth()
@Controller('lists')
export class IdeaController {
  constructor(private readonly ideas: IdeaService) {}

  /** The lists themselves. */
  @Get()
  async getLists(@CurrentUser() me: Session) {
    return { items: await this.ideas.getLists(me.id) };
  }

  @Post()
  createList(@CurrentUser() me: Session, @Body() dto: SaveListDto) {
    return this.ideas.createList(me.id, dto);
  }

  @Put(':list')
  @HttpCode(204)
  updateList(
    @CurrentUser() me: Session,
    @List() list: ListKey,
    @Body() dto: SaveListDto,
  ): Promise<void> {
    return this.ideas.updateList(me.id, list, dto);
  }

  /** With everything on it. */
  @Delete(':list')
  @HttpCode(204)
  removeList(@CurrentUser() me: Session, @List() list: ListKey): Promise<void> {
    return this.ideas.removeList(me.id, list);
  }

  @Get(':list')
  async getAll(@CurrentUser() me: Session, @List() list: ListKey) {
    return { items: await this.ideas.getAll(me.id, list) };
  }

  @Post(':list')
  create(
    @CurrentUser() me: Session,
    @List() list: ListKey,
    @Body() dto: SaveIdeaDto,
  ): Promise<CreatedDto> {
    return this.ideas.create(me.id, list, dto);
  }

  @Put(':list/:id')
  @HttpCode(204)
  update(
    @CurrentUser() me: Session,
    @List() list: ListKey,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveIdeaDto,
  ): Promise<void> {
    return this.ideas.update(me.id, list, id, dto);
  }

  // Before :id, so "done" isn't taken for one
  @Delete(':list/done')
  @HttpCode(204)
  removeDone(@CurrentUser() me: Session, @List() list: ListKey): Promise<void> {
    return this.ideas.removeDone(me.id, list);
  }

  @Delete(':list/:id')
  @HttpCode(204)
  remove(
    @CurrentUser() me: Session,
    @List() list: ListKey,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.ideas.remove(me.id, list, id);
  }
}
