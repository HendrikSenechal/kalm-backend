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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { CreatedDto } from '../common/common.dto';
import { Upload } from '../common/upload';
import { SaveFriendDto, SeenDto } from './friend.dto';
import { PHOTO_TYPES } from '../photo/photo.rules';
import { FriendService } from './friend.service';

@ApiTags('Friends')
@ApiBearerAuth()
@Controller('friends')
export class FriendController {
  constructor(private readonly friends: FriendService) {}

  @Get()
  async getAll(@CurrentUser() me: Session) {
    return {
      items: await this.friends.withPhotos(
        me.id,
        await this.friends.getAll(me.id),
      ),
    };
  }

  @Post()
  create(
    @CurrentUser() me: Session,
    @Body() dto: SaveFriendDto,
  ): Promise<CreatedDto> {
    return this.friends.create(me.id, dto);
  }

  @Put(':id')
  @HttpCode(204)
  update(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveFriendDto,
  ): Promise<void> {
    return this.friends.update(me.id, id, dto);
  }

  @Put(':id/seen')
  @HttpCode(204)
  setSeen(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() { day }: SeenDto,
  ): Promise<void> {
    return this.friends.setSeen(me.id, id, day);
  }

  @Put(':id/photo')
  @HttpCode(204)
  @UseInterceptors(Upload(Object.values(PHOTO_TYPES), 5))
  setPhoto(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: Express.Multer.File,
  ): Promise<void> {
    return this.friends.setPhoto(me.id, id, file);
  }

  @Delete(':id/photo')
  @HttpCode(204)
  removePhoto(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.friends.setPhoto(me.id, id, null);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<void> {
    return this.friends.remove(me.id, id);
  }

  /** One friend, with everything you did together. */
  @Get(':id')
  async getOne(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
  ) {
    const found = await this.friends.getOne(me.id, id);
    return (await this.friends.withPhotos(me.id, [found]))[0];
  }
}
