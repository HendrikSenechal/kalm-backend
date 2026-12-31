import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { NOTE_TONES, type NoteTone } from '../common/enums';
import { OptionalText, Text } from '../common/validators';

/** A list of your own. */
export class SaveListDto {
  @Text(50) name: string;
  /** Left out, it stays as it is */
  @IsOptional() @IsIn(NOTE_TONES) tone?: NoteTone;
}

export class SaveIdeaDto {
  @Text(500) title: string;
  @IsOptional() @IsBoolean() done?: boolean;
  /** Left out, it stays as it is */
  @OptionalText(50) category?: string | null;
}

/** Something on a list of your own, by the name of that list. */
export class SaveNoteDto extends SaveIdeaDto {
  @Text(50) list: string;
}
