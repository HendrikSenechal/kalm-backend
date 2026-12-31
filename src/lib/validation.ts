import {
  BadRequestException,
  type Type,
  type ValidationError,
  type ValidationPipeOptions,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

// { "steps.0.name": ["..."] }, also for what's wrong inside a list
function flatten(errors: ValidationError[], prefix = ''): [string, string[]][] {
  return errors.flatMap((error) => {
    const path = `${prefix}${error.property}`;
    return [
      ...(error.constraints
        ? [[path, Object.values(error.constraints)] as [string, string[]]]
        : []),
      ...flatten(error.children ?? [], `${path}.`),
    ];
  });
}

const RULES = {
  whitelist: true,
  forbidNonWhitelisted: true,
  forbidUnknownValues: true,
};

const toException = (errors: ValidationError[] = []) =>
  new BadRequestException({
    message: 'Some of the values are not valid',
    details: { body: Object.fromEntries(flatten(errors)) },
  });

export const VALIDATION: ValidationPipeOptions = {
  ...RULES,
  transform: true,
  exceptionFactory: toException,
};

/** The same check a request's body gets, for values from elsewhere. */
export async function toDto<T extends object>(
  dto: Type<T>,
  values: object,
): Promise<T> {
  const instance = plainToInstance(dto, values);
  const errors = await validate(instance, RULES);
  if (errors.length) throw toException(errors);
  return instance;
}
