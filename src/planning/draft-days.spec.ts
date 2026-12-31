import { addDays, dayRange, toMinutes, weekday } from '../common/dates';
import { type Block, draftDays, type DraftInput, lighten } from './draft-days';

const MONDAY = '2027-02-01';
const SUNDAY = addDays(MONDAY, 6);
const WEEK = dayRange(MONDAY, SUNDAY);

const input = (over: Partial<DraftInput> = {}): DraftInput => ({
  days: WEEK.map((day) => ({
    day,
    wake: '07:00',
    bed: '23:00',
    from: null,
    busy: [
      { from: '07:00', to: '07:30', what: 'Morning routine' },
      { from: '12:30', to: '13:00', what: 'Lunch' },
      { from: '18:30', to: '19:00', what: 'Dinner' },
      ...(weekday(day) === 2
        ? [{ from: '19:00', to: '20:30', what: 'Football training' }]
        : []),
    ],
    titles: weekday(day) === 2 ? ['Football training'] : [],
    paused: false,
  })),
  windDown: 30,
  state: 'steady',
  habits: [
    {
      name: 'Meditate',
      when: 'morning',
      sport: false,
      days: WEEK,
      timesLeft: null,
    },
    {
      name: 'Journal',
      when: 'evening',
      sport: false,
      days: WEEK,
      timesLeft: null,
    },
    {
      name: 'Go for a run',
      when: 'afternoon',
      sport: true,
      days: [],
      timesLeft: { [MONDAY]: 2 },
    },
  ],
  tasks: [
    { title: 'Thesis', by: '2027-06-15', once: false },
    { title: 'Career task', by: addDays(MONDAY, 3), once: false },
    { title: 'Pay the bill', by: null, once: true },
  ],
  friends: ['An', 'Bo'],
  unwind: [],
  breakfast: false,
  hardMoment: null,
  ...over,
});

const of = (blocks: Block[], day: string) =>
  blocks.filter((one) => one.day === day);
const daysWith = (blocks: Block[], title: string) =>
  blocks.filter((one) => one.title === title).map(({ day }) => day);

describe('draftDays', () => {
  const blocks = draftDays(input());

  it('fills every day', () => {
    for (const day of WEEK)
      expect(of(blocks, day).length).toBeGreaterThanOrEqual(5);
  });

  it('gives football two hours', () => {
    const [run] = input().habits.filter(({ sport }) => sport);
    const block = draftDays(
      input({ habits: [{ ...run, name: 'Voetbal' }] }),
    ).find(({ title }) => title === 'Voetbal')!;
    const at = (time: string) =>
      Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    expect(at(block.endTime) - at(block.startTime)).toBe(120);
  });

  it('never overlaps, also not with what is there', () => {
    for (const { day, busy } of input().days) {
      const all = [
        ...busy,
        ...of(blocks, day).map((one) => ({
          from: one.startTime,
          to: one.endTime,
        })),
      ].toSorted((a, b) => a.from.localeCompare(b.from));
      all
        .slice(1)
        .forEach((one, index) => expect(one.from >= all[index].to).toBe(true));
    }
  });

  it('stays between waking and the end of the evening', () => {
    for (const { startTime, endTime } of blocks) {
      expect(startTime >= '07:00' && endTime <= '22:30').toBe(true);
    }
  });

  it('starts with what is due first, and stops after it', () => {
    const work = of(blocks, MONDAY).filter(({ kind }) => kind === 'work');
    expect(work[0].title).toBe('Career task');
    expect(work.map(({ title }) => title)).toContain('Thesis');
    expect(
      daysWith(blocks, 'Career task').every((day) => day <= addDays(MONDAY, 3)),
    ).toBe(true);
  });

  it('gives each habit its days, and a loose end one', () => {
    expect(daysWith(blocks, 'Meditate')).toEqual(WEEK);
    expect(daysWith(blocks, 'Journal')).toEqual(WEEK);
    const runs = daysWith(blocks, 'Go for a run');
    expect(runs).toHaveLength(2);
    // Not on top of football
    expect(runs).not.toContain(addDays(MONDAY, 1));
    expect(daysWith(blocks, 'Pay the bill')).toHaveLength(1);
    expect(blocks.find(({ title }) => title === 'Pay the bill')?.kind).toBe(
      'todo',
    );
  });

  it('leaves Sunday without work', () =>
    expect(of(blocks, SUNDAY).some(({ kind }) => kind === 'work')).toBe(false));

  it('works in small pieces in a hard week, but keeps the days full', () => {
    const hard = draftDays(input({ state: 'struggling' }));
    for (const day of WEEK)
      expect(of(hard, day).length).toBeGreaterThanOrEqual(5);
    for (const { kind, startTime, endTime } of hard) {
      if (kind === 'work') {
        expect(toMinutes(endTime) - toMinutes(startTime)).toBeLessThanOrEqual(
          45,
        );
      }
    }
  });

  it('has something on when it is usually hard', () => {
    const on = draftDays(input({ hardMoment: '21:30', friends: [] }));
    for (const day of WEEK) {
      expect(
        of(on, day).some(
          (one) => one.startTime <= '21:15' && one.endTime >= '21:15',
        ),
      ).toBe(true);
    }
  });

  it('starts from now today', () => {
    const [first] = input().days;
    const late = draftDays(input({ days: [{ ...first, from: '15:00' }] }));
    expect(late.length).toBeGreaterThan(2);
    expect(late.every(({ startTime }) => startTime >= '15:00')).toBe(true);
  });

  it('has a lighter version', () => {
    const light = lighten(of(blocks, MONDAY));
    expect(light).toHaveLength(4);
    expect(light.filter(({ kind }) => kind === 'work')).toHaveLength(1);
  });
});

describe('a shift at work', () => {
  const shift = { from: '09:00', to: '17:00', what: 'Work' };
  const late = { from: '14:00', to: '22:00', what: 'Work' };
  const withShift = (busy: typeof shift) =>
    draftDays(
      input({
        days: input().days.map((frame) => ({
          ...frame,
          busy: [busy],
          away: 8 * 60,
        })),
      }),
    );

  it.each([shift, late])('from $from to $to is left alone', (busy) => {
    const blocks = withShift(busy);
    expect(blocks.length).toBeGreaterThan(WEEK.length);
    expect(
      blocks.filter(
        ({ startTime, endTime }) => startTime < busy.to && endTime > busy.from,
      ),
    ).toEqual([]);
  });

  it('leaves room for one thing to work on at most', () => {
    const work = withShift(late).filter(({ kind }) => kind === 'work');
    expect(work.length).toBeGreaterThan(0);
    for (const day of WEEK) {
      expect(work.filter((block) => block.day === day).length).toBeLessThan(2);
    }
  });
});
