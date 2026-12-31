import { type GoalTerm } from '../common/enums';
import { arrange, forToday, isNear, termFor } from './goal.rules';

const areas = [
  { id: 'care', name: 'Me' },
  { id: 'work', name: 'School and work' },
  { id: 'learning', name: 'Learning' },
];
const item = (id: number, more: object = {}) => ({
  id,
  goalId: null,
  areaId: null,
  day: null,
  doneDay: null,
  term: null as GoalTerm | null,
  title: `${id}`,
  ...more,
});
const goal = (id: number, term: GoalTerm, more: object = {}) => ({
  ...item(id, more),
  term,
});
const ids = (rows: { id: number }[]) => rows.map(({ id }) => id);

describe('arrange', () => {
  it('puts what matters most first, then what comes first', () => {
    const { todos } = arrange(
      [],
      [
        item(1),
        item(2, { areaId: 'learning', day: '2026-12-01' }),
        item(3, { areaId: 'work' }),
        item(4, { areaId: 'work', day: '2026-12-30' }),
        item(5, { areaId: 'care' }),
        item(6, { areaId: 'care', doneDay: '2026-12-01' }),
      ],
      areas,
    );
    expect(ids(todos)).toEqual([5, 4, 3, 2, 1, 6]);
  });

  it('takes the area of the goal, and of the goals above it', () => {
    const { goals, todos } = arrange(
      [
        goal(1, 'long', { areaId: 'work' }),
        goal(2, 'medium', { goalId: 1 }),
        goal(3, 'short', { goalId: 2 }),
      ],
      [item(1, { goalId: 3 }), item(2, { goalId: 3, areaId: 'care' })],
      areas,
    );
    expect(goals.map(({ area }) => area)).toEqual(['work', 'work', 'work']);
    expect(todos.map(({ area }) => area)).toEqual(['care', 'work']);
  });

  it('gives a to-do the term of its goal, or else short', () => {
    const { todos } = arrange(
      [goal(1, 'long')],
      [item(1, { goalId: 1 }), item(2)],
      areas,
    );
    expect(todos.map(({ term }) => term)).toEqual(['long', 'short']);
  });

  it('counts the steps of a goal, and ignores a parent that does not take longer', () => {
    const { goals } = arrange(
      [
        goal(1, 'long'),
        goal(2, 'short', { goalId: 1, doneDay: '2026-12-01' }),
        goal(3, 'short', { goalId: 2 }),
      ],
      [item(1, { goalId: 1 })],
      areas,
    );
    expect(goals.find(({ id }) => id === 1)).toMatchObject({
      steps: 2,
      stepsDone: 1,
    });
    expect(goals.find(({ id }) => id === 3)!.goalId).toBeNull();
  });

  it('treats a removed area as none', () => {
    const { todos } = arrange([], [item(1, { areaId: 'gone' })], areas);
    expect(todos[0]).toMatchObject({ areaId: null, area: null });
  });
});

describe('termFor', () => {
  it.each([
    [null, 'short'],
    ['2026-12-20', 'short'],
    ['2027-01-03', 'short'],
    ['2027-01-04', 'medium'],
    ['2027-01-27', 'medium'],
    ['2027-01-28', 'long'],
  ])('puts something for %s on the %s list', (day, term) =>
    expect(termFor(day, '2026-12-27')).toBe(term),
  );
});

describe('the term of a to-do', () => {
  const terms = (more: object, goals: ReturnType<typeof goal>[] = []) =>
    arrange(goals, [item(1, more)], areas).todos[0].term;

  it('is its own, or else short', () => {
    expect(terms({ term: 'medium' })).toBe('medium');
    expect(terms({})).toBe('short');
  });

  it('is that of its goal when it has one', () =>
    expect(terms({ term: 'short', goalId: 9 }, [goal(9, 'long')])).toBe(
      'long',
    ));
});

describe('isNear', () => {
  it.each([
    ['short', '2026-12-28', '2026-12-29'],
    ['medium', '2027-01-03', '2027-01-04'],
    ['long', '2027-01-27', '2027-01-28'],
  ] as const)('counts a %s term in its own steps', (term, near, later) => {
    expect(isNear(near, term, '2026-12-27')).toBe(true);
    expect(isNear(later, term, '2026-12-27')).toBe(false);
  });

  it('is near when it is late', () =>
    expect(isNear('2026-12-01', 'short', '2026-12-27')).toBe(true));

  it('ends a month at the last day of a shorter one', () => {
    expect(isNear('2027-02-28', 'long', '2027-01-31')).toBe(true);
    expect(isNear('2027-03-01', 'long', '2027-01-31')).toBe(false);
  });
});

describe('forToday', () => {
  const day = '2026-12-27';
  const todo = (id: number, more: object = {}) => ({
    ...item(id, more),
    term: 'short' as GoalTerm,
    ...more,
  });

  it('fills up to three with the most important', () =>
    expect(
      ids(forToday([todo(1), todo(2), todo(3, { day }), todo(4)], day)),
    ).toEqual([1, 2, 3]));

  it('shows all that is due, and what was done today', () =>
    expect(
      ids(
        forToday(
          [
            todo(1),
            todo(2, { day }),
            todo(3, { day: '2026-12-20' }),
            todo(4, { day }),
            todo(5, { doneDay: day }),
            todo(6, { doneDay: '2026-12-26' }),
          ],
          day,
        ),
      ),
    ).toEqual([2, 3, 4, 5]));

  it('keeps what has a later day until it is near', () =>
    expect(
      ids(
        forToday(
          [
            todo(1, { day: '2027-01-02' }),
            todo(2, { day: '2027-01-02', term: 'medium' }),
            todo(3),
          ],
          day,
        ),
      ),
    ).toEqual([2, 3]));
});
