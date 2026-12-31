import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsObject,
  IsString,
  IsUrl,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { type NotificationType } from '../common/enums';

export class NotificationDto {
  id: number;
  type: NotificationType;
  title: string;
  body: string;
  path: string;
  read: boolean;
  createdAt: string;
}

export class NotificationListDto {
  items: NotificationDto[];
  unread: number;
}

export class PushKeyDto {
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'The VAPID public key; null when push is not set up',
  })
  publicKey: string | null;
}

export class PushKeysDto {
  @ApiProperty()
  @IsString()
  @MaxLength(255)
  p256dh: string;

  @ApiProperty()
  @IsString()
  @MaxLength(255)
  auth: string;
}

export class PushSubscriptionInputDto {
  @ApiProperty({ description: "The browser's push endpoint" })
  @IsUrl({ require_tld: false })
  @MaxLength(700)
  endpoint: string;

  @ApiProperty({ type: PushKeysDto })
  @IsObject()
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys: PushKeysDto;
}

export class PushEndpointDto {
  @ApiProperty()
  @IsString()
  @MaxLength(700)
  endpoint: string;
}
