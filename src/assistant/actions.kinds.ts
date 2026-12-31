import { z } from 'zod';
import {
  BLOCK_PLACES,
  CHECKIN_MOMENTS,
  COLOR_MODES,
  FREQUENCIES,
  GOAL_TERMS,
  GUIDE_SOURCES,
  GUIDE_TYPES,
  CONTACT_KINDS,
  HANGOUT_KINDS,
  INTENSITIES,
  MEAL_CONTEXTS,
  MEAL_KINDS,
  QUIT_LOG_KINDS,
  TIMES_OF_DAY,
  TONES,
  PLANNER_TOPICS,
} from '../common/enums';
import { PlanDays, Range } from './plan-days';

// What the assistant can change. The shapes only tell it what there is; the
// real checks are the DTOs of the app's own screens (actions.service.ts).

const Day = z.string().describe('YYYY-MM-DD');
const Time = z.string().describe('HH:MM');
const Feel = z.number().nullable().describe('1 (bad) to 5 (good)');
const Note = z.string().nullable();
const AreaId = z.string().nullable();
const Id = z
  .number()
  .nullable()
  .optional()
  .describe('Of the one to change; left out for a new one');
const ListCategory = z
  .string()
  .nullable()
  .describe(
    'Only when they name one, and then it is not in the title; one they use already is written the same',
  );

const nutrition = {
  kcal: z.number().nullable(),
  protein: z.number().nullable(),
  carbs: z.number().nullable(),
  fat: z.number().nullable(),
};
const Amount = {
  times: z.number().describe('A week; 0: not suggested'),
  minutes: z.number(),
};
const Rhythm = z
  .object({ bed: Time.nullable(), wake: Time.nullable() })
  .partial();

export const KINDS = {
  plan: {
    about:
      'Something in the planner: an appointment, a time block, or a task for some time on one set day (without a startTime). Without a day it is a todo.',
    key: { id: Id },
    shape: {
      title: z.string().describe('Short, in their own words'),
      day: Day,
      startTime: Time.nullable(),
      endTime: Time.nullable().describe(
        'Football takes 2 hours, unless they say otherwise',
      ),
      notes: Note,
      topic: z
        .enum(PLANNER_TOPICS)
        .nullable()
        .describe('What it is about, for its colour; null when unsure'),
      done: z.boolean(),
    },
  },
  todo: {
    about:
      'One thing to do, at some point or by a day. Also everything they ask to be reminded of or held to. It is on one of their three lists, between their goals: short-term (days), medium-term (weeks) or long-term (months). What is nearly due or late is on their home screen.',
    key: { id: Id },
    shape: {
      title: z.string().describe('Short, in their own words'),
      goalId: z.number().nullable().describe('The goal it is a step towards'),
      term: z
        .enum(GOAL_TERMS)
        .nullable()
        .describe(
          'Only without a day, or when they say which list: with a day the app picks it',
        ),
      areaId: AreaId.describe(
        'The id out of "areas" that fits best (health and appointments for themselves: taking care). Always give it, unless it has a goal',
      ),
      day: Day.nullable().describe('To be done by, YYYY-MM-DD'),
      time: Time.nullable().describe(
        'When to remind them on that day; only when they name a time',
      ),
      notes: Note,
      done: z.boolean(),
    },
  },
  goal: {
    about:
      'Something they want to reach: short (within days), medium (within weeks) or long (within months). A to-do is one thing to do, a goal takes several.',
    key: { id: Id },
    shape: {
      title: z.string(),
      term: z.enum(GOAL_TERMS),
      goalId: z
        .number()
        .nullable()
        .describe(
          'The goal it is part of, which has to take longer: a medium or long one for short, a long one for medium',
        ),
      areaId: AreaId.describe(
        'The id out of "areas" that fits best; always give it',
      ),
      why: Note.describe('Why it matters to them'),
      day: Day.nullable().describe('When they want to be there, YYYY-MM-DD'),
      done: z.boolean(),
    },
  },
  idea: {
    about:
      'An idea for this app itself: something to add or change in it later. Not for anything else they want to do.',
    key: { id: Id },
    shape: {
      title: z.string().describe('The idea, in their own words'),
      category: ListCategory,
      done: z.boolean().describe('It is in the app now'),
    },
  },
  reading: {
    about:
      'Something on their reading list: a book, an article or anything else they want to read.',
    key: { id: Id },
    shape: {
      title: z.string().describe('The title, with the author if they gave it'),
      category: ListCategory,
      done: z.boolean().describe('They have read it'),
    },
  },
  note: {
    about:
      'Something on one of the lists they made themselves in Notes, like films to see. Not for the reading list or ideas for this app.',
    key: { id: Id },
    shape: {
      list: z
        .string()
        .describe(
          'The name of that list; look at note_list for those there are. A new name makes a new list: only when they ask for one',
        ),
      title: z.string().describe('In their own words'),
      category: ListCategory,
      done: z.boolean(),
    },
  },
  note_list: {
    about:
      'A list of their own in Notes, next to the reading list and app ideas. What is on it is saved with note.',
    key: { id: Id },
    shape: { name: z.string().describe('Short, like "Films"') },
  },
  habit: {
    about: 'A habit to follow. To tick one off, use save_habit_log.',
    key: { id: Id },
    shape: {
      name: z.string(),
      icon: z
        .string()
        .describe(
          'star, sunrise, moon, droplet, flower, leaf, footprints, dumbbell, bike, pen, book, music, heart, home, brush, apple, salad, coffee, pill or phone',
        ),
      timeOfDay: z.enum(TIMES_OF_DAY),
      frequency: z
        .enum(FREQUENCIES)
        .describe('weekly: `every` times a week; interval: every `every` days'),
      weekdays: z
        .array(z.number())
        .describe('For weekdays: 1 (Monday) to 7 (Sunday)'),
      every: z.number(),
      target: z.number().describe('How many times on a day; usually 1'),
      unit: z.string().nullable().describe('Like "glasses"'),
      reminderTime: Time.nullable(),
      sport: z
        .string()
        .nullable()
        .describe('Done by itself by a workout of this type'),
      routineId: z
        .number()
        .nullable()
        .describe('Done by itself by finishing this routine'),
      archived: z.boolean(),
    },
  },
  habit_log: {
    about: 'Ticks a habit off on a day; count 0 unticks it.',
    key: { habitId: z.number(), day: Day },
    shape: { count: z.number().describe("The day's total") },
  },
  routine: {
    about:
      'An ordered list of steps, like the morning routine. `steps` replaces the whole list: look first, and keep the id of the steps that stay. The steps with id "sleep", "affirmations", "goal" and "journal" in the morning routine, and "journal" in the evening routine, can move, but can\'t be removed or renamed; what "goal" shows is goalText in the settings. startTime is the usual time, on every day; for one day, use save_routine_time.',
    key: { id: Id },
    shape: {
      name: z.string(),
      timeOfDay: z.enum(TIMES_OF_DAY),
      startTime: Time.nullable(),
      steps: z.array(
        z.object({
          id: z.string().optional().describe('Leave out for a new step'),
          name: z.string(),
          minutes: z.number().nullable().optional(),
        }),
      ),
    },
  },
  routine_time: {
    about:
      'Puts a routine at another time on one day, like the morning routine at 06:00 tomorrow. The other days keep the usual time.',
    key: { routineId: z.number(), day: Day },
    shape: {
      startTime: Time.nullable().describe('null: the usual time again'),
    },
  },
  planned_day: {
    about:
      'Whether a day counts as planned: then the app rearranges it by itself when something changes, like a late morning or a new appointment. plan_days does this already for the days it plans.',
    key: { day: Day },
    shape: { planned: z.boolean() },
  },
  routine_log: {
    about:
      'Which steps of a routine are done on a day. The step "sleep" only counts once last night\'s score is saved with save_sleep, or when they say there is none; "journal" only once they wrote something, saved with save_journal for that moment.',
    key: { routineId: z.number(), day: Day },
    shape: {
      done: z.array(z.string()).describe('The ids of all the steps done'),
    },
  },
  checkin: {
    about:
      'How they felt at some moment. Only when they give a mood or plainly ask to log it.',
    key: { id: Id },
    shape: {
      day: Day,
      time: Time,
      moment: z.enum(CHECKIN_MOMENTS),
      mood: z.number().describe('1 (very low) to 5 (great)'),
      energy: z.number().nullable().describe('1 to 5'),
      tags: z.array(z.string()).describe('Feelings, lowercase'),
      note: Note,
    },
  },
  journal: {
    about:
      'What they wrote about their day or what is on their mind. Only when they ask to write it down, in their own words. There is one for the morning and one for the evening routine a day, and as many as they like in between.',
    key: { id: Id },
    shape: {
      day: Day,
      time: Time.nullable(),
      moment: z
        .enum(CHECKIN_MOMENTS)
        .describe('Leave out for one in between the routines'),
      text: z.string(),
    },
  },
  sleep: {
    about: 'The night that ended on this day.',
    key: { day: Day },
    shape: {
      bedtime: Time.nullable(),
      wakeTime: Time.nullable(),
      score: z.number().nullable().describe("Garmin's, 0 to 100"),
      rested: Feel,
    },
  },
  day_plan: {
    about:
      "A day's priorities (at most three, the whole list) and how the day went: the evening's entry in the journal.",
    key: { day: Day },
    shape: {
      priorities: z.array(z.object({ text: z.string(), done: z.boolean() })),
      review: Note,
    },
  },
  meal: {
    about:
      'A meal they had. Calories only when they give them or ask for an estimate.',
    key: { id: Id },
    shape: {
      kind: z.enum(MEAL_KINDS),
      description: z.string(),
      day: Day,
      time: Time,
      ...nutrition,
      hungerBefore: Feel,
      fullnessAfter: Feel,
      energyAfter: Feel,
      moodAfter: Feel,
      context: z.enum(MEAL_CONTEXTS).nullable(),
      rushed: z.boolean(),
    },
  },
  water: {
    about: 'What they drank on a day.',
    key: { day: Day },
    shape: {
      ml: z
        .number()
        .describe("The day's total: look first when they had one more glass"),
    },
  },
  workout: {
    about: 'A workout they did. One still to come belongs in the planner.',
    key: { id: Id },
    shape: {
      type: z
        .string()
        .describe('running, cycling, walking, football or another sport'),
      day: Day,
      time: Time,
      minutes: z.number(),
      distanceKm: z.number().nullable(),
      intensity: z.enum(INTENSITIES).nullable(),
      feelingBefore: Feel,
      feelingAfter: Feel,
      footballKind: z.enum(['training', 'match']).nullable(),
      notes: Note,
    },
  },
  friend: {
    about: 'A friend to stay in touch with.',
    key: { id: Id },
    shape: {
      name: z.string(),
      group: z.string().nullable(),
      withGroup: z
        .boolean()
        .describe(
          'Only met together with that group: suggest the whole group, never them alone',
        ),
      everyDays: z
        .number()
        .nullable()
        .describe("How often they'd like to see them, in days"),
      birthday: Day.nullable(),
      notes: Note,
      inactive: z
        .boolean()
        .describe('Kept, but without reminders or suggestions about them'),
    },
  },
  hangout: {
    about:
      'A time they saw or called friends. Look up the friends for the ids.',
    key: { id: Id },
    shape: {
      friendIds: z.array(z.number()),
      day: Day,
      kind: z.enum(HANGOUT_KINDS),
      activity: z.string().nullable(),
      feeling: Feel,
      note: Note,
    },
  },
  guide: {
    about:
      'An entry of the guide book. For changing one, or when they plainly ask to add one; else use proposals.',
    key: { id: Id },
    shape: {
      type: z.enum(GUIDE_TYPES),
      title: z.string(),
      body: z.string().nullable(),
      steps: z.array(
        z.object({
          text: z.string(),
          seconds: z.number().nullable().optional(),
        }),
      ),
      tags: z.array(z.string()),
      source: z.enum(GUIDE_SOURCES),
    },
  },
  letting_go: {
    about: 'Something they chose to stop.',
    key: { id: Id },
    shape: {
      name: z.string(),
      startDay: Day,
      reason: z.string().nullable(),
      plan: z.string().nullable().describe('What they will do instead'),
      onToday: z.boolean().describe('Shown on the first screen'),
      archived: z.boolean(),
    },
  },
  letting_go_log: {
    about:
      'An urge, a slip, or a day they say went without ("free"). Only what they tell, never a guess.',
    key: { id: Id, lettingGoId: z.number() },
    shape: {
      kind: z.enum(QUIT_LOG_KINDS),
      day: Day,
      time: Time,
      strength: z.number().nullable().describe('Of the urge, 1 to 5'),
      triggers: z.array(z.string()),
      note: Note,
    },
  },
  settings: {
    about:
      'The settings. Give only what changes; a list replaces the whole list, so look first.',
    key: {},
    shape: {
      aboutMe: z
        .object({
          birthday: Day.nullable(),
          gender: z
            .string()
            .nullable()
            .describe('Man, Woman, Non-binary, Other or their own word'),
          heightCm: z.number().nullable(),
          weightKg: z.number().nullable(),
          town: z
            .string()
            .nullable()
            .describe(
              'Only the town. For their street or postcode, send them to the settings',
            ),
          work: z.string().nullable().describe('Work or study'),
          food: z
            .string()
            .nullable()
            .describe('Allergies, a diet, what they like to eat'),
          description: z
            .string()
            .nullable()
            .describe(
              'Who they are, in their own words. This replaces the whole text: look first and keep what is there',
            ),
        })
        .partial()
        .describe(
          'What the app knows about them. Only when they ask to remember or change it',
        ),
      targets: z
        .object({
          ...nutrition,
          waterMl: z.number().nullable(),
          sportMinutes: z.number().nullable().describe('Moving, a day'),
        })
        .partial()
        .describe('Daily targets'),
      rhythm: z
        .object({
          workday: Rhythm,
          weekend: Rhythm,
          windDown: z.number().describe('Minutes before bedtime; 0 for none'),
          anchors: z
            .array(z.object({ name: z.string(), time: Time }))
            .describe('Fixed moments, like lunch'),
        })
        .partial(),
      week: z
        .object({
          sports: z
            .array(z.object({ name: z.string(), ...Amount }))
            .describe('The whole list: keep the others'),
          work: z.object(Amount).partial(),
          todos: z.object(Amount).partial(),
          friends: z.object(Amount).partial(),
          free: z
            .object(Amount)
            .partial()
            .describe('Time to unwind, all of it together'),
          unwind: z
            .array(z.object({ name: z.string(), minutes: z.number() }))
            .describe(
              'What they unwind with, like drawing or a game. The whole list: keep the others',
            ),
        })
        .partial()
        .describe(
          'How much of everything the planner suggests in a week, and how long each time',
        ),
      pushes: z
        .object({
          morning: Time.nullable(),
          food: Time.nullable(),
          lettingGo: Time.nullable(),
          evening: Time.nullable(),
          checkup: z.boolean(),
        })
        .partial()
        .describe('When their phone gets a notification; null for none'),
      maxTone: z.enum(TONES).describe('How firm you may get'),
      pauses: z
        .array(z.object({ from: Day, to: Day.nullable() }))
        .describe(
          'Days when nothing is asked or counted; `to` null: until they end it',
        ),
      areas: z
        .array(z.object({ id: z.string().optional(), name: z.string() }))
        .describe(
          'The areas of life for goals and to-dos, most important first. The whole list; keep the ids, leave the id out for a new one. When they put one above another, move only that one: the others keep their place',
        ),
      goalText: z
        .string()
        .nullable()
        .describe(
          'What they work towards, in their own words, to read every morning; null for none. Not one of their goals with to-dos',
        ),
      calendarBlocks: z
        .array(
          z.object({
            match: z
              .string()
              .describe('A word in the title, like the name of their work'),
            title: z.string(),
            minutes: z.number(),
            place: z.enum(BLOCK_PLACES),
          }),
        )
        .describe(
          'What the planner puts by itself before or after every appointment of their calendars with that word, like getting ready before work. The whole list: keep the others',
        ),
      emergencyContacts: z.array(
        z.object({
          name: z.string(),
          phone: z.string(),
          kind: z.enum(CONTACT_KINDS).nullable().optional(),
        }),
      ),
    },
  },
  profile: {
    about: 'What to call them, and light or dark colours.',
    key: {},
    shape: { name: z.string(), colorMode: z.enum(COLOR_MODES) },
  },
} satisfies Record<
  string,
  { about: string; key: z.ZodRawShape; shape: z.ZodRawShape }
>;

export type KindName = keyof typeof KINDS;
export const KIND_NAMES = Object.keys(KINDS) as [KindName, ...KindName[]];
export const isKind = (name: string): name is KindName =>
  Object.hasOwn(KINDS, name);

// Only what can be deleted on its own screen too
export const REMOVABLE = [
  'plan',
  'todo',
  'goal',
  'idea',
  'reading',
  'note',
  'note_list',
  'habit',
  'routine',
  'checkin',
  'journal',
  'meal',
  'workout',
  'friend',
  'hangout',
  'guide',
  'letting_go',
  'letting_go_log',
] as const satisfies readonly KindName[];

export const Look = z.object({
  what: z.enum(KIND_NAMES),
  from: Day.optional().describe('For what has days; a week ago when left out'),
  to: Day.optional().describe('Two weeks from now when left out'),
});

export const Remove = z.object({
  what: z.enum(REMOVABLE),
  id: z.number(),
  lettingGoId: z.number().optional().describe('Only for letting_go_log'),
});

const inputSchema = (shape: z.ZodType) => {
  const { $schema: _SCHEMA, ...schema } = z.toJSONSchema(shape);
  return { ...schema, type: 'object' as const };
};

/** The tools as Claude gets them: look, plan days, delete, and one to save each kind. */
export const TOOLS = [
  {
    name: 'look',
    description:
      'Reads what is in the app, with the ids needed to change it. "plan" also gives when their own calendars, like a work schedule, are busy.',
    input_schema: inputSchema(Look),
  },
  ...KIND_NAMES.map((name) => {
    const { about, key, shape } = KINDS[name];
    return {
      name: `save_${name}`,
      description: `${about} Saves right away. Leave out what doesn't change or isn't known.`,
      input_schema: inputSchema(
        z.object({
          ...key,
          ...z.object(shape as z.ZodRawShape).partial().shape,
        }),
      ),
    };
  }),
  {
    name: 'know_them',
    description:
      'For planning whole days or a week: how they have been lately, the last four weeks from their journal and everything they track, and what is already on these days.',
    input_schema: inputSchema(Range),
  },
  {
    name: 'plan_days',
    description:
      'Puts whole days in the planner at once, after know_them: its draft, with your changes. Saves right away what fits, and tells what does not. For one or two things, use save_plan.',
    input_schema: inputSchema(PlanDays),
  },
  {
    name: 'delete',
    description:
      'Asks them to confirm deleting something: it is only gone after their tap.',
    input_schema: inputSchema(Remove),
  },
];
