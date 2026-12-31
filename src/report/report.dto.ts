import { IsIn } from 'class-validator';

export class WriteReportDto {
  /** The week that runs now, so far, or the one before it */
  @IsIn(['this', 'last']) week: 'this' | 'last';
}
