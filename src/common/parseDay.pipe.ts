import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { DAY_PATTERN } from './dates';

@Injectable()
export class ParseDayPipe implements PipeTransform {
  transform(value: string): string {
    if (!DAY_PATTERN.test(value)) {
      throw new BadRequestException('Must be a day (YYYY-MM-DD)');
    }
    return value;
  }
}
