import { z } from 'zod';
import { fillGaps } from './fill-gaps';

const Shape = z.object({
  text: z.string(),
  flag: z.boolean(),
  page: z.string().nullable(),
  items: z.array(z.object({ id: z.number(), note: z.string().nullable() })),
});

describe('fillGaps', () => {
  it('fills in what may be empty', () =>
    expect(Shape.parse(fillGaps(Shape, { text: 'hi' }))).toEqual({
      text: 'hi',
      flag: false,
      page: null,
      items: [],
    }));

  it('also inside a list, and keeps what is there', () =>
    expect(
      Shape.parse(
        fillGaps(Shape, { text: 'hi', page: '/', items: [{ id: 1 }] }),
      ),
    ).toMatchObject({ page: '/', items: [{ id: 1, note: null }] }));

  it("doesn't make up what has to be there", () =>
    expect(Shape.safeParse(fillGaps(Shape, {})).success).toBe(false));
});
