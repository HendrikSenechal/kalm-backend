import { NotFoundException } from '@nestjs/common';

/** A change to one of your own rows: nothing matched means it isn't there. */
export function assertFound([result]: [
  { affectedRows: number },
  ...unknown[],
]) {
  if (!result.affectedRows) throw new NotFoundException('No such item');
}
