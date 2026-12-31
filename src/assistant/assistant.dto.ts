import { OptionalText } from '../common/validators';

export class SendMessageDto {
  @OptionalText(10000) text?: string;
}
