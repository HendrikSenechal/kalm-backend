import type { TimeOfDay } from '../common/enums';
import type { RoutineStep } from '../drizzle/schema.types';

/** The webapp asks for last night's score, or that there is none. */
const SLEEP: RoutineStep = {
  id: 'sleep',
  name: 'Sleep score',
  minutes: null,
};

/** The webapp shows five affirmations to say for this step. */
const AFFIRMATIONS: RoutineStep = {
  id: 'affirmations',
  name: 'Affirmations',
  minutes: null,
};

/** And for this one the goal text of the settings, to read. */
const GOAL: RoutineStep = { id: 'goal', name: 'My goal', minutes: null };

/** To write in the journal; the webapp only counts it once there's a text. */
export const JOURNAL: RoutineStep = {
  id: 'journal',
  name: 'Journal',
  minutes: null,
};

const FIXED = [SLEEP, AFFIRMATIONS, GOAL, JOURNAL];

// Their own step for it becomes the fixed one, instead of having two
const OWN_JOURNAL =
  /^((write|schrijf) (in )?)?((a|my|the|mijn|het) )?(journal(ing)?|diary|dagboek)( schrijven)?$/i;

type Routine = { id: number; timeOfDay: TimeOfDay; steps: RoutineStep[] };

const firstOf = <T extends Routine>(routines: T[], timeOfDay: TimeOfDay) =>
  routines
    .filter((routine) => routine.timeOfDay === timeOfDay)
    .reduce<T | null>((a, b) => (a && a.id < b.id ? a : b), null);

/**
 * The first morning routine always has the sleep score, the affirmations, and
 * the goal when there is one; that one and the first evening routine have the
 * journal. They can move, but not go: left out, they come back at the start.
 * Other routines don't have them.
 */
export function withFixedSteps<T extends Routine>(
  routines: T[],
  hasGoal: boolean,
): T[] {
  const morning = firstOf(routines, 'morning');
  const evening = firstOf(routines, 'evening');
  return routines.map((routine) => {
    const allowed =
      routine === morning
        ? [SLEEP, JOURNAL, AFFIRMATIONS, ...(hasGoal ? [GOAL] : [])]
        : routine === evening
          ? [JOURNAL]
          : [];
    const kept = new Set<RoutineStep>();
    const steps = routine.steps.flatMap((step) => {
      const fixed =
        allowed.includes(JOURNAL) && OWN_JOURNAL.test(step.name.trim())
          ? JOURNAL
          : FIXED.find(({ id }) => id === step.id);
      if (!fixed) return [step];
      if (!allowed.includes(fixed) || kept.has(fixed)) return [];
      kept.add(fixed);
      return [fixed];
    });
    const isMissing = (step: RoutineStep) =>
      allowed.includes(step) && !kept.has(step);
    if (isMissing(AFFIRMATIONS)) steps.unshift(AFFIRMATIONS);
    if (isMissing(GOAL)) {
      steps.splice(steps.indexOf(AFFIRMATIONS) + 1, 0, GOAL);
    }
    if (isMissing(JOURNAL)) {
      // After the sleep score, wherever that is
      steps.splice(steps.indexOf(SLEEP) + 1, 0, JOURNAL);
    }
    if (isMissing(SLEEP)) steps.unshift(SLEEP);
    return { ...routine, steps };
  });
}

const USUAL_MINUTES = 30;

/** How long a routine takes; half an hour when no step says so. */
export const minutesOf = ({
  steps,
}: {
  steps: { minutes: number | null }[];
}): number =>
  steps.reduce((sum, { minutes }) => sum + (minutes ?? 0), 0) || USUAL_MINUTES;
