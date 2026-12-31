import type { TimeOfDay } from '../common/enums';
import { withFixedSteps } from './routine.rules';

const routine = (id: number, timeOfDay: TimeOfDay, ...ids: string[]) => ({
  id,
  timeOfDay,
  steps: ids.map((step) => ({ id: step, name: step, minutes: null })),
});
const idsOf = (...routines: ReturnType<typeof routine>[]) =>
  withFixedSteps(routines, false).map(({ steps }) =>
    steps
      .map(({ id }) => id)
      .filter((id) => id !== 'sleep' && id !== 'journal'),
  );

describe('withFixedSteps', () => {
  it('asks for the sleep score first, or where it was put', () => {
    const steps = (...ids: string[]) =>
      withFixedSteps(
        [routine(1, 'morning', ...ids), routine(2, 'evening', 'sleep', 'c')],
        true,
      ).map((one) => one.steps.map(({ id }) => id));
    expect(steps('a')).toEqual([
      ['sleep', 'journal', 'affirmations', 'goal', 'a'],
      ['journal', 'c'],
    ]);
    expect(steps('affirmations', 'goal', 'a', 'sleep')).toEqual([
      ['affirmations', 'goal', 'a', 'sleep', 'journal'],
      ['journal', 'c'],
    ]);
  });

  it('has the journal in the first evening routine, or where it was put', () => {
    const steps = (...routines: ReturnType<typeof routine>[]) =>
      withFixedSteps(routines, false).map((one) =>
        one.steps.map(({ id }) => id),
      );
    expect(
      steps(
        routine(1, 'evening', 'a', 'journal', 'b', 'journal'),
        routine(2, 'evening', 'journal', 'c'),
        routine(3, 'afternoon', 'journal', 'd'),
      ),
    ).toEqual([['a', 'journal', 'b'], ['c'], ['d']]);
  });

  it.each(['Journaling', 'Write in my journal', 'Dagboek schrijven'])(
    'makes their own step "%s" the fixed one',
    (name) => {
      const own = [
        { id: 'x', name: 'Read', minutes: 5 },
        { id: 'y', name, minutes: 10 },
      ];
      const [{ steps }] = withFixedSteps(
        [{ ...routine(1, 'evening'), steps: own }],
        false,
      );
      expect(steps.map(({ id }) => id)).toEqual(['x', 'journal']);
    },
  );

  it('puts them first when they are not there', () => {
    expect(idsOf(routine(1, 'morning', 'a', 'b'))).toEqual([
      ['affirmations', 'a', 'b'],
    ]);
  });

  it('leaves them where they were put, once', () => {
    expect(
      idsOf(routine(1, 'morning', 'a', 'affirmations', 'b', 'affirmations')),
    ).toEqual([['a', 'affirmations', 'b']]);
    expect(idsOf(routine(1, 'morning', 'a', 'affirmations'))).toEqual([
      ['a', 'affirmations'],
    ]);
  });

  it('keeps their own name', () => {
    const [{ steps }] = withFixedSteps(
      [
        {
          ...routine(1, 'morning'),
          steps: [{ id: 'affirmations', name: 'Other', minutes: 5 }],
        },
      ],
      false,
    );
    expect(steps.slice(2)).toEqual([
      { id: 'affirmations', name: 'Affirmations', minutes: null },
    ]);
  });

  it('has the goal after them, or where it was put, when there is one', () => {
    const idsWithGoal = (...ids: string[]) =>
      withFixedSteps([routine(1, 'morning', ...ids)], true)[0]
        .steps.map(({ id }) => id)
        .filter((id) => id !== 'sleep' && id !== 'journal');
    expect(idsWithGoal('a', 'affirmations', 'b')).toEqual([
      'a',
      'affirmations',
      'goal',
      'b',
    ]);
    expect(idsWithGoal('goal', 'a')).toEqual(['affirmations', 'goal', 'a']);
    expect(idsWithGoal('affirmations', 'a', 'goal')).toEqual([
      'affirmations',
      'a',
      'goal',
    ]);
    expect(idsOf(routine(1, 'morning', 'goal', 'a'))).toEqual([
      ['affirmations', 'a'],
    ]);
  });

  it('has them in the first morning routine only', () => {
    expect(
      idsOf(
        routine(3, 'morning', 'a', 'affirmations'),
        routine(2, 'morning', 'b'),
        routine(1, 'evening', 'affirmations', 'c'),
      ),
    ).toEqual([['a'], ['affirmations', 'b'], ['c']]);
  });
});
