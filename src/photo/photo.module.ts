import { Module } from '@nestjs/common';
import { PhotoController } from './photo.controller';
import { PhotoService } from './photo.service';
import { StorageService } from './storage.service';

@Module({
  controllers: [PhotoController],
  providers: [PhotoService, StorageService],
  exports: [PhotoService],
})
export class PhotoModule {}
