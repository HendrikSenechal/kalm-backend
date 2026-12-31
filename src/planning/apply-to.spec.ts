import { addDays } from '../common/dates';
import { type Block } from './draft-days';
import {
  applyTo,
  daysSaidSomethingAbout,
  isWholeWeek,
  namedDays,
} from './plan-days';

const block = (
  id: string,
  day: string,
  title: string,
  kind: Block['kind'] = 'work',
): Block => ({
  id,
  day,
  title,
  kind,
  startTime: '09:00',
  endTime: '10:30',
});
const DRAFT = [
  block('a', '2027-02-01', 'Thesis'),
  block('b', '2027-02-02', 'Thesis'),
  block('c', '2027-02-03', 'Walk', 'move'),
];

it('knows which days something is said about', () =>
  expect([
    ...daysSaidSomethingAbout({
      work: [{ block: '2027-02-01#3', title: 'a', firstStep: 'b' }],
      days: [
        { day: '2027-02-02', fullness: 'full', changes: [] },
        { day: '2027-02-03', fullness: 'only_added' },
      ],
    }),
  ]).toEqual(['2027-02-03', '2027-02-01']));

// 28 December 2026 is a Monday
it.each([
  ['Keep Wednesday free this week', ['2026-12-30']],
  ['maak morgen en vrijdag rustiger', ['2026-12-29', '2027-01-01']],
  ['Plan my whole week, but keep Wednesday free', null],
  ['Plan the entire week', null],
  ['Plan from tomorrow until Friday', null],
  ['Make it easier', null],
])('knows which days "%s" is about', (text, expected) => {
  const isNamed = namedDays(text, '2026-12-28');
  const week = Array.from({ length: 7 }, (_, index) =>
    addDays('2026-12-28', index),
  );
  expect(isNamed && week.filter(isNamed)).toEqual(expected);
});

it('knows a whole week', () => {
  expect(isWholeWeek('Plan the entire week')).toBe(true);
  expect(isWholeWeek('Keep Wednesday free this week')).toBe(false);
});

describe('applyTo', () => {
  it('keeps what nothing is said about', () =>
    expect(applyTo(DRAFT, { days: [] }).map(({ title }) => title)).toEqual([
      'Thesis',
      'Thesis',
      'Walk',
    ]));

  it('takes over the steps, moves and leaves out', () => {
    const items = applyTo(DRAFT, {
      work: [{ block: 'a', title: 'Thesis: outline', firstStep: 'Open it' }],
      days: [
        { day: '2027-02-02', changes: [{ block: 'b', leaveOut: true }] },
        { day: '2027-02-03', changes: [{ block: 'c', startTime: '15:00' }] },
      ],
    });
    expect(items).toEqual([
      {
        day: '2027-02-01',
        title: 'Thesis: outline',
        notes: 'Open it',
        topic: 'goal',
        startTime: '09:00',
        endTime: '10:30',
      },
      // As long as it was
      {
        day: '2027-02-03',
        title: 'Walk',
        notes: undefined,
        topic: 'sport',
        startTime: '15:00',
        endTime: '16:30',
      },
    ]);
  });

  it('leaves a day free but for what is added', () =>
    expect(
      applyTo(DRAFT.slice(0, 1), {
        days: [
          {
            day: '2027-02-01',
            fullness: 'free',
            add: [{ title: 'Dentist', startTime: '11:00' }],
          },
        ],
      }).map(({ title }) => title),
    ).toEqual(['Dentist']));
});

describe('namedDays, counted from today', () => {
  it('knows the day after tomorrow from tomorrow', () => {
    const isNamed = namedDays('Plan the day after tomorrow', '2027-02-01')!;
    expect([isNamed('2027-02-02'), isNamed('2027-02-03')]).toEqual([
      false,
      true,
    ]);
  });
});
