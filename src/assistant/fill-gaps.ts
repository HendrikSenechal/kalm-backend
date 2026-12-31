import { z } from 'zod';

/** Fields a model left out that may be empty: null, or an empty list. */
export function fillGaps(schema: z.ZodType, input: unknown): unknown {
  if (!(schema instanceof z.ZodObject)) return input;
  if (typeof input !== 'object' || input === null) return input;
  const filled = { ...input } as Record<string, unknown>;
  for (const [name, field] of Object.entries(
    schema.shape as Record<string, z.ZodType>,
  )) {
    const list = field instanceof z.ZodArray;
    if (filled[name] === undefined) {
      const empty = [null, [], false].find(
        (value) => field.safeParse(value).success,
      );
      if (empty !== undefined) filled[name] = empty;
    } else if (list && Array.isArray(filled[name])) {
      filled[name] = filled[name].map((item) =>
        fillGaps(field.element as z.ZodType, item),
      );
    }
  }
  return filled;
}
