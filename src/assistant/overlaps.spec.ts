import { overlapsWith } from './overlaps';

const at = (title: string, startTime: string | null, endTime?: string) => ({
  title,
  startTime,
  endTime: endTime ?? null,
});

describe('overlapsWith', () => {
  it('names what is at the same time', () => {
    expect(
      overlapsWith(at('Thesis', '13:00', '16:00'), [
        at('Therapy', '14:00', '15:00'),
        at('Gym', '16:00', '17:00'),
        at('Lunch', '12:00', '13:00'),
        at('Call', '13:30'),
        at('Laundry', null),
      ]),
    ).toEqual(['Therapy, 14:00 to 15:00', 'Call, 13:30 to 13:45']);
  });

  it('counts with what ends after midnight', () => {
    expect(
      overlapsWith(at('Late film', '23:00', '23:30'), [
        at('Night shift', '22:00', '06:00'),
      ]),
    ).toEqual(['Night shift, 22:00 to 06:00']);
  });

  it('has nothing to say about a task without a time', () => {
    expect(
      overlapsWith(at('Laundry', null), [at('Gym', '10:00', '11:00')]),
    ).toEqual([]);
  });
});
