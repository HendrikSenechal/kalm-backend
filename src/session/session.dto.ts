import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsOptional, IsString } from 'class-validator';

export class LoginRequestDto {
  @ApiProperty({ example: 'me@example.com' })
  @IsString()
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'password' })
  @IsString()
  password: string;

  @ApiProperty({
    required: false,
    example: true,
    description:
      'Stay signed in on this device: a token that lasts AUTH_JWT_REMEMBER_INTERVAL instead of AUTH_JWT_EXPIRATION_INTERVAL',
  })
  @IsOptional()
  @IsBoolean()
  remember?: boolean;
}

export class LoginResponseDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  token: string;
}
