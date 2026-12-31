import { DEFAULT_SETTINGS } from '../drizzle/default-settings';
import { suggest, type WeekInput } from './suggestion.rules';

// A Wednesday, in a week from Monday 28 December
const week = (more: Partial<WeekInput> = {}): WeekInput => ({
  from: '2026-12-28',
  to: '2027-01-03',
  today: '2026-12-30',
  pauses: [],
  week: DEFAULT_SETTINGS.week,
  habits: [],
  todos: [],
  goals: [],
  friends: [],
  planned: [],
  before: [],
  workouts: [],
  ...more,
});
const habit = (more: object = {}) => ({
  id: 1,
  name: 'Meditate',
  sport: null,
  routineId: null,
  frequency: 'daily' as const,
  weekdays: [],
  every: 1,
  startDay: '2026-12-01',
  target: 1,
  counts: {},
  ...more,
});
const plan = (title: string, day: string, more: object = {}) => ({
  title,
  day,
  topic: 'other' as const,
  isWork: false,
  friendIds: [],
  ...more,
});
const friend = ({
  id = 1,
  ...more
}: { id?: number; [key: string]: unknown } = {}) => ({
  id: String(id),
  name: 'Emma',
  group: null,
  friendIds: [id],
  metBy: [id],
  everyDays: 30,
  daysAgo: 37,
  overdue: 7,
  ...more,
});
const find = (input: WeekInput, id: string) =>
  suggest(input).find((row) => row.id === id);
const run = {
  id: 2,
  name: 'Go for a run',
  sport: 'running',
  frequency: 'weekly' as const,
  every: 2,
};

describe('habits', () => {
  it('counts the days left that have no moment yet', () => {
    const planned = [plan('Meditate', '2027-01-01')];
    const counts = { '2026-12-30': 1 };
    expect(
      find(week({ habits: [habit({ counts })], planned }), 'habit-1')?.times,
    ).toBe(3);
  });

  it('counts what is left of a number of times a week', () => {
    const habits = [habit({ ...run, counts: { '2026-12-28': 1 } })];
    expect(find(week({ habits }), 'sport-2')?.times).toBe(1);
    const planned = [plan('Running', '2027-01-02')];
    expect(find(week({ habits, planned }), 'sport-2')).toBeUndefined();
  });

  it('leaves out what is in a routine or done in many small bits', () => {
    const habits = [habit({ routineId: 3 }), habit({ id: 2, target: 8 })];
    expect(suggest(week({ habits })).map(({ kind }) => kind)).not.toContain(
      'habit',
    );
  });
});

describe('the length of a sport', () => {
  it('is two hours for football, also by what a habit is linked to', () => {
    expect(find(week(), 'sport-own-1')?.title).toBe('Football');
    const training = habit({ ...run, name: 'Training', sport: 'football' });
    const habits = [training, habit({ ...run, id: 3 })];
    expect(find(week({ habits }), 'sport-2')?.minutes).toBe(120);
    expect(find(week({ habits }), 'sport-3')?.minutes).toBe(45);
  });
});

describe('friends', () => {
  it('come after habits and movement when it is only a week later', () => {
    const kinds = suggest(
      week({ habits: [habit(), habit(run)], friends: [friend()] }),
    ).map(({ kind }) => kind);
    expect(kinds.indexOf('friend')).toBeGreaterThan(kinds.indexOf('habit'));
    expect(kinds.indexOf('friend')).toBeGreaterThan(kinds.indexOf('sport'));
    expect(kinds.at(-1)).toBe('friend');
  });

  it('never come before a habit, however many there are', () => {
    const habits = [1, 2, 3, 4].map((id) => habit({ id, name: `Habit ${id}` }));
    const kinds = suggest(
      week({ habits, friends: [friend({ daysAgo: 300, overdue: 270 })] }),
    ).map(({ kind }) => kind);
    expect(kinds.lastIndexOf('habit')).toBeLessThan(kinds.indexOf('friend'));
  });

  it('move up when it has been far too long', () => {
    const kinds = suggest(
      week({ friends: [friend({ daysAgo: 80, overdue: 50 })] }),
    ).map(({ kind }) => kind);
    expect(kinds.indexOf('friend')).toBeLessThan(kinds.indexOf('free'));
  });

  it('are as many as asked, also before it is time, longest ago first', () => {
    const friends = [1, 2, 3, 4].map((id) =>
      friend({ id, name: `Friend ${id}`, daysAgo: 10 + id, overdue: id - 20 }),
    );
    const ids = (input: WeekInput) =>
      suggest(input)
        .filter(({ kind }) => kind === 'friend')
        .map(({ id }) => id);
    expect(ids(week({ friends }))).toEqual([
      'friend-4',
      'friend-3',
      'friend-2',
    ]);
    const planned = [plan('Coffee', '2027-01-02', { friendIds: [4] })];
    expect(ids(week({ friends, planned }))).toEqual(['friend-3', 'friend-2']);
  });

  it('are left out when they are seen this week or planned already', () => {
    expect(
      find(
        week({ friends: [friend({ daysAgo: 1, overdue: -29 })] }),
        'friend-1',
      ),
    ).toBeUndefined();
    const planned = [plan('Dinner', '2027-01-09', { friendIds: [1] })];
    expect(
      find(week({ friends: [friend()], planned }), 'friend-1'),
    ).toBeUndefined();
  });
});

describe('a group of friends', () => {
  const group = {
    ...friend(),
    id: 'group-Football',
    name: 'the Football group',
    group: 'Football',
    friendIds: [1, 2, 3],
    metBy: [1, 2],
  };

  it('is suggested as a whole', () => {
    expect(
      find(week({ friends: [group] }), 'friend-group-Football'),
    ).toMatchObject({ title: 'See the Football group', friendIds: [1, 2, 3] });
  });

  it('is met with one of those only seen there, and is no sport', () => {
    const of = (friendIds: number[]) =>
      suggest(
        week({
          friends: [group],
          planned: [
            plan('See the Football group', '2027-01-01', { friendIds }),
          ],
        }),
      ).map(({ title }) => title);
    expect(of([1, 2, 3])).not.toContain('See the Football group');
    expect(of([1, 2, 3])).toContain('Football');
    // Someone who's in it, but also seen alone
    expect(of([3])).toContain('See the Football group');
  });
});

describe('to-dos and goals', () => {
  const todo = {
    id: 1,
    title: 'Call the bank',
    day: null,
    done: false,
    isWork: false,
  };
  it('leaves out what is planned or done', () => {
    expect(find(week({ todos: [todo] }), 'todo-1')).toBeDefined();
    expect(
      find(week({ todos: [{ ...todo, done: true }] }), 'todo-1'),
    ).toBeUndefined();
    const planned = [plan('Call the bank', '2027-01-02')];
    expect(find(week({ todos: [todo], planned }), 'todo-1')).toBeUndefined();
  });

  it('fills the blocks for work with what is on the list', () => {
    const goal = {
      ...todo,
      title: 'Career task',
      term: 'medium' as const,
      steps: 0,
      stepsDone: 0,
    };
    const other = { ...goal, id: 2, title: 'Thesis', day: '2027-01-04' };
    const both = week({ goals: [goal, other] });
    // Five blocks: a turn each, what's due first
    expect(find(both, 'goal-2')?.times).toBe(3);
    expect(find(both, 'goal-1')?.times).toBe(2);
    const planned = ['2026-12-30', '2026-12-31', '2027-01-01'].map((day) =>
      plan('Report', day, { topic: 'work', isWork: true }),
    );
    expect(find({ ...both, planned }, 'goal-1')?.times).toBe(1);
    expect(find({ ...both, planned }, 'goal-1')?.minutes).toBe(90);
    expect(find(week({ goals: [{ ...goal, steps: 2 }] }), 'goal-1')).toBe(
      undefined,
    );
  });
});

describe('the whole list', () => {
  it('does not fill up with one kind', () => {
    const todos = Array.from({ length: 20 }, (_, id) => ({
      id,
      title: `Something ${id}`,
      day: '2026-12-31',
      done: false,
      isWork: false,
    }));
    const kinds = suggest(week({ todos, habits: [habit()] })).map(
      ({ kind }) => kind,
    );
    expect(kinds.filter((kind) => kind === 'todo')).toHaveLength(6);
    expect(kinds).toEqual(expect.arrayContaining(['habit', 'sport', 'free']));
  });

  it('suggests each sport as often and as long as in the settings', () => {
    expect(find(week(), 'sport-own-0')).toMatchObject({
      title: 'Fresh air',
      times: 3,
      minutes: 30,
    });
    const planned = [plan('Walk with music', '2026-12-31')];
    const workouts = [{ type: 'football', day: '2026-12-28' }];
    const input = week({ planned, workouts });
    expect(find(input, 'sport-own-0')?.times).toBe(2);
    expect(find(input, 'sport-own-1')).toBeUndefined();
  });

  it('puts a sport and the habit for it together', () => {
    const sports = [{ name: 'Running', times: 3, minutes: 40 }];
    const input = week({
      habits: [habit(run)],
      week: { ...DEFAULT_SETTINGS.week, sports },
    });
    expect(find(input, 'sport-2')).toMatchObject({ times: 3, minutes: 40 });
    expect(find(input, 'sport-own-0')).toBeUndefined();
  });

  describe('time to unwind', () => {
    const unwinding = (more: Partial<WeekInput> = {}) =>
      suggest(week(more))
        .filter(({ kind }) => kind === 'free')
        .map(({ title, times }) => [title, times]);
    const own = (names: string[], times = 3) => ({
      ...DEFAULT_SETTINGS.week,
      free: { times, minutes: 60 },
      unwind: names.map((name) => ({ name, minutes: 45 })),
    });

    it('is with something else each time, longest ago first', () => {
      const before = [
        { title: 'Drawing', day: '2026-12-22' },
        { title: 'Guitar', day: '2026-12-12' },
      ];
      const names = ['Drawing', 'Guitar', 'TV', 'Puzzle'];
      expect(
        unwinding({ week: own(names), before })
          .map(([title]) => title)
          .slice(2),
      ).toEqual(['Guitar']);
      const planned = [plan('Guitar', '2026-12-31')];
      const left = unwinding({ week: own(names), before, planned });
      expect(left).toHaveLength(2);
      expect(left).toEqual(
        expect.arrayContaining([
          ['Puzzle', 1],
          ['TV', 1],
        ]),
      );
    });

    it('starts with others the next week', () => {
      const names = ['Drawing', 'Guitar', 'TV', 'Puzzle'];
      const next = { from: '2027-01-04', to: '2027-01-10' };
      expect(unwinding({ week: own(names, 2), ...next })).not.toEqual(
        unwinding({ week: own(names, 2) }),
      );
    });

    it('comes again when there are fewer options than times', () => {
      const times = unwinding({ week: own(['Drawing', 'TV']) });
      expect(times.map(([, count]) => count)).toEqual([2, 1]);
    });

    it('leaves out a habit, and is free time without options', () => {
      const habits = [habit({ name: 'Guitar' })];
      expect(unwinding({ week: own(['Playing guitar']), habits })).toEqual([
        ['Free time', 3],
      ]);
      expect(unwinding({ week: own([]) })).toEqual([['Free time', 3]]);
    });
  });

  it('suggests nothing of what is set to zero', () => {
    const none = { times: 0, minutes: 30 };
    const input = week({
      week: {
        sports: [],
        work: none,
        todos: none,
        friends: none,
        free: none,
        unwind: [],
      },
      friends: [friend()],
      todos: [
        {
          id: 1,
          title: 'Bill',
          day: '2026-12-29',
          done: false,
          isWork: false,
        },
      ],
    });
    expect(suggest(input)).toEqual([]);
  });

  it('is empty for a week that is over or on a break', () => {
    expect(suggest(week({ today: '2027-01-04' }))).toEqual([]);
    const pauses = [{ from: '2026-12-20', to: null }];
    expect(suggest(week({ pauses, habits: [habit()] }))).toEqual([]);
  });
});
