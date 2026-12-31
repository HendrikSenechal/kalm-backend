import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { PhotoService } from './photo.service';

@ApiTags('Photos')
@Controller('photos')
export class PhotoController {
  constructor(private readonly photos: PhotoService) {}

  /** Without signing in, but only at an address the API gave out. */
  @Public()
  @Get(':name')
  @Header('Cache-Control', 'private, max-age=1209600, immutable')
  // The app is on another address of the same site
  @Header('Cross-Origin-Resource-Policy', 'same-site')
  async open(
    @Param('name') name: string,
    @Query('until') until: string,
    @Query('key') key: string,
  ): Promise<StreamableFile> {
    const photo = await this.photos.open({ name, until, key });
    if (!photo) throw new NotFoundException('No such photo');
    return new StreamableFile(photo.content, { type: photo.type });
  }
}
