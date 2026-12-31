import { Module } from '@nestjs/common';
import { FriendController } from './friend.controller';
import { HangoutController } from './hangout.controller';
import { FriendService } from './friend.service';
import { PhotoModule } from '../photo/photo.module';
import { DrizzleModule } from '../drizzle/drizzle.module';

@Module({
  imports: [DrizzleModule, PhotoModule],
  controllers: [FriendController, HangoutController],
  providers: [FriendService],
  exports: [FriendService],
})
export class FriendModule {}
