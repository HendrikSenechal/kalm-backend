import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Upload } from '../common/upload';
import { ATTACHMENT_TYPES } from '../ai/ai.service';
import { SendMessageDto } from './assistant.dto';
import { AssistantService } from './assistant.service';

@ApiTags('Assistant')
@ApiBearerAuth()
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('messages')
  async getMessages(@CurrentUser() me: Session) {
    return { items: await this.assistant.getMessages(me.id) };
  }

  /** A message, with a photo, PDF or text file if you like (not kept). */
  @ApiConsumes('multipart/form-data')
  @Post('messages')
  @UseInterceptors(Upload(ATTACHMENT_TYPES, 15))
  send(
    @CurrentUser() me: Session,
    @Body() { text }: SendMessageDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.assistant.send(me.id, text ?? '', file);
  }

  /** Undoes something the assistant did, or confirms deleting it. */
  @Post('messages/:id/actions/:index')
  @HttpCode(200)
  tap(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Param('index', ParseIntPipe) index: number,
  ) {
    return this.assistant.tap(me.id, id, index);
  }

  @Delete('messages')
  @HttpCode(204)
  clear(@CurrentUser() me: Session) {
    return this.assistant.clear(me.id);
  }

  /** Guide book entries out of text, a photo or a file, to check first. */
  @ApiConsumes('multipart/form-data')
  @Post('proposals')
  @HttpCode(200)
  @UseInterceptors(Upload(ATTACHMENT_TYPES, 15))
  async propose(
    @Body() { text }: SendMessageDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return { items: await this.assistant.propose(text ?? '', file) };
  }
}
