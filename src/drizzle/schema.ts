import {
  type AnyMySqlColumn,
  mysqlTable,
  varchar,
  int,
  bigint,
  date,
  decimal,
  timestamp,
  index,
  json,
  text,
  tinyint,
  unique,
  primaryKey,
} from 'drizzle-orm/mysql-core';
import {
  type CheckinMoment,
  type ColorMode,
  type ContactKind,
  type Frequency,
  type GoalTerm,
  type GuideSource,
  type GuideType,
  type HangoutKind,
  type Intensity,
  type MealContext,
  type MealKind,
  type NotificationType,
  type PlannerTopic,
  type BlockPlace,
  type CalendarColor,
  type ListKey,
  type NoteTone,
  type QuitLogKind,
  type TimeOfDay,
  type Tone,
} from '../common/enums';

// Every table belongs to an account and goes with it when it's deleted. Days
// and times are Belgian (common/dates.ts); how things feel is 1 to 5.

const key = () =>
  bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey();
const owner = () =>
  bigint('USER_ID', { mode: 'number' })
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });
const day = () => date('DAY', { mode: 'string' }).notNull();
const time = (name: string) => varchar(name, { length: 5 });
const createdAt = () =>
  timestamp('CREATED_AT', { mode: 'string' }).defaultNow().notNull();

export interface Rhythm {
  bed: string | null;
  wake: string | null;
}

// A part of your life that goals and to-dos belong to
export interface Area {
  id: string;
  name: string;
}

export interface Calendar {
  id: string;
  // In your words, like "Work"
  name: string;
  url: string;
  color: CalendarColor;
}

// Put before or after the appointments with `match` in them, like getting ready
export interface CalendarBlock {
  match: string;
  title: string;
  minutes: number;
  place: BlockPlace;
}

// What you tell about yourself, for the app and its AIs; null: not filled in
export interface AboutMe {
  birthday: string | null;
  gender: string | null;
  heightCm: number | null;
  weightKg: number | null;
  // Only for the app: an AI gets no more than the town
  street: string | null;
  postcode: string | null;
  town: string | null;
  // Work or study
  work: string | null;
  // Allergies, a diet, what you like
  food: string | null;
  description: string | null;
}

// How often in a week, and how long each time
export interface Amount {
  times: number;
  minutes: number;
}

export interface Settings {
  aboutMe: AboutMe;
  // Daily meal targets; null: not set
  targets: {
    kcal: number | null;
    protein: number | null;
    carbs: number | null;
    fat: number | null;
    waterMl: number | null;
    sportMinutes: number | null;
  };
  rhythm: {
    workday: Rhythm;
    weekend: Rhythm;
    // Minutes before bedtime to remind; 0: no reminder
    windDown: number;
    // Fixed moments in the day, like lunch at 12:30
    anchors: { name: string; time: string }[];
  };
  // What a good week has, for the suggestions next to the planner
  week: {
    sports: ({ name: string } & Amount)[];
    // Filled with goals and to-dos for work or study
    work: Amount;
    // The other to-dos
    todos: Amount;
    friends: Amount;
    // Time to unwind: how often in total, and with what. The minutes are for
    // when there's nothing in the list
    free: Amount;
    unwind: { name: string; minutes: number }[];
  };
  // The push notifications, at most one of each a day; null: none
  pushes: {
    morning: string | null;
    food: string | null;
    lettingGo: string | null;
    evening: string | null;
    // At another moment every day
    checkup: boolean;
  };
  maxTone: Tone;
  // Rough days or holidays: nothing asked and nothing counted. `to` null:
  // until it's switched off
  pauses: { from: string; to: string | null }[];
  // `kind` left out or null: not said
  emergencyContacts: {
    name: string;
    phone: string;
    kind?: ContactKind | null;
  }[];
  // What matters most first
  areas: Area[];
  // What they work towards, in their words: read every morning. Null: not set
  goalText: string | null;
  // Shown in the planner and planned around, by their secret iCal links
  calendars: Calendar[];
  calendarBlocks: CalendarBlock[];
}

export const DEFAULT_SETTINGS: Settings = {
  aboutMe: {
    birthday: null,
    gender: null,
    heightCm: null,
    weightKg: null,
    street: null,
    postcode: null,
    town: null,
    work: null,
    food: null,
    description: null,
  },
  targets: {
    kcal: null,
    protein: null,
    carbs: null,
    fat: null,
    waterMl: 2000,
    sportMinutes: 30,
  },
  rhythm: {
    workday: { bed: null, wake: null },
    weekend: { bed: null, wake: null },
    windDown: 30,
    anchors: [],
  },
  week: {
    sports: [
      { name: 'Fresh air', times: 3, minutes: 30 },
      { name: 'Football', times: 1, minutes: 120 },
    ],
    work: { times: 5, minutes: 90 },
    todos: { times: 3, minutes: 30 },
    friends: { times: 3, minutes: 120 },
    free: { times: 3, minutes: 60 },
    unwind: [
      { name: 'Drawing', minutes: 45 },
      { name: 'Playing guitar', minutes: 30 },
      { name: 'Coloring', minutes: 45 },
      { name: 'Playing a game', minutes: 60 },
      { name: 'Watching TV', minutes: 60 },
    ],
  },
  pushes: {
    morning: '08:00',
    food: '12:30',
    lettingGo: '20:30',
    evening: '21:30',
    checkup: true,
  },
  maxTone: 'balanced',
  pauses: [],
  emergencyContacts: [],
  areas: [
    { id: 'care', name: 'Taking care of myself' },
    { id: 'work', name: 'School and work' },
    { id: 'learning', name: 'Learning' },
  ],
  goalText: null,
  calendars: [],
  calendarBlocks: [],
};

export const user = mysqlTable('user', {
  id: key(),
  active: tinyint('ACTIVE').default(1).notNull(),
  email: varchar('EMAIL', { length: 255 })
    .notNull()
    .unique('idx_user_email_unique'),
  name: varchar('NAME', { length: 255 }).notNull(),
  password: varchar('PASSWORD', { length: 255 }).notNull(),
  // In every token: raising it (a new password) ends all the older ones
  tokenVersion: int('TOKEN_VERSION').default(1).notNull(),
  colorMode: varchar('COLOR_MODE', { length: 10 })
    .$type<ColorMode>()
    .default('system')
    .notNull(),
  // The secret in the address of the calendar feed, which Google Calendar
  // fetches without signing in; a new one ends the old address
  calendarToken: varchar('CALENDAR_TOKEN', { length: 64 }).unique(
    'idx_user_calendar_token_unique',
  ),
  settings: json('SETTINGS').$type<Settings>().notNull(),
});

export interface RoutineStep {
  id: string;
  name: string;
  minutes: number | null;
}

// An ordered list of steps, like the morning routine
export const routine = mysqlTable('routine', {
  id: key(),
  userId: owner(),
  name: varchar('NAME', { length: 100 }).notNull(),
  timeOfDay: varchar('TIME_OF_DAY', { length: 10 })
    .$type<TimeOfDay>()
    .notNull(),
  // When it usually starts: an anchor in the day
  startTime: time('START_TIME'),
  steps: json('STEPS').$type<RoutineStep[]>().notNull(),
  createdAt: createdAt(),
});

export const routineLog = mysqlTable(
  'routine_log',
  {
    id: key(),
    userId: owner(),
    routineId: bigint('ROUTINE_ID', { mode: 'number' })
      .notNull()
      .references(() => routine.id, { onDelete: 'cascade' }),
    day: day(),
    // The ids of the steps done
    done: json('DONE').$type<string[]>().notNull(),
    // When the last step was ticked; null: not all done
    completedAt: time('COMPLETED_AT'),
  },
  (table) => [unique('idx_routine_log_day').on(table.routineId, table.day)],
);

// A routine at another time on one day: around work, or as you asked
export const routineDay = mysqlTable(
  'routine_day',
  {
    id: key(),
    userId: owner(),
    routineId: bigint('ROUTINE_ID', { mode: 'number' })
      .notNull()
      .references(() => routine.id, { onDelete: 'cascade' }),
    day: day(),
    startTime: time('START_TIME').notNull(),
    // 1: you chose it, so planning that day again leaves it alone
    chosen: tinyint('CHOSEN').notNull().default(0),
  },
  (table) => [unique('idx_routine_day').on(table.routineId, table.day)],
);

/** Another time for a fixed moment of the settings, like dinner, on one day. */
export const anchorDay = mysqlTable(
  'anchor_day',
  {
    id: key(),
    userId: owner(),
    // They have no id; with another name in the settings this no longer counts
    name: varchar('NAME', { length: 100 }).notNull(),
    day: day(),
    startTime: time('START_TIME').notNull(),
  },
  (table) => [unique('idx_anchor_day').on(table.userId, table.name, table.day)],
);

/** When something in your planner is; without a time it's a task for that day. */
export interface Slot {
  startTime: string | null;
  endTime: string | null;
}

/** A routine that got another time on one day. */
export interface MovedRoutine {
  id: number;
  title: string;
  startTime: string | null;
  // How it was that day; null: at its usual time
  was: { startTime: string; chosen: boolean } | null;
}

/** What a planned day was last worked out around, to notice what changes. */
export interface PlannedState {
  // Put there by you: they keep their time
  pinned: number[];
  // The to-dos that were given a place once
  offered: number[];
  // Just undone: that's how it stays, until something else changes
  isUndone?: boolean;
  // Null: look at it as it is now, without changing anything
  seen: {
    // `want`: where it belongs, for when there's room again
    items: (Slot & { id: number; want: Slot })[];
    events: Slot[];
    // The times of the routines and meals
    moments: Record<string, string | null>;
    // When a routine was finished
    finished: Record<string, string>;
  } | null;
}

/** What was last rearranged on a planned day. */
export interface PlannedChange {
  at: string;
  items: { id: number; title: string; was: Slot; now: Slot }[];
  added: { id: number; title: string; startTime: string }[];
  // `on`: also the evening before, or the morning after
  routines: (MovedRoutine & {
    on: string;
    from: string | null;
    to: string;
  })[];
}

/** A day that's planned: it's rearranged when something changes. */
export const plannedDay = mysqlTable(
  'planned_day',
  {
    id: key(),
    userId: owner(),
    day: day(),
    state: json('STATE').$type<PlannedState>().notNull(),
    change: json('CHANGE_MADE').$type<PlannedChange>(),
  },
  (table) => [unique('idx_planned_day').on(table.userId, table.day)],
);

export const habit = mysqlTable('habit', {
  id: key(),
  userId: owner(),
  name: varchar('NAME', { length: 100 }).notNull(),
  icon: varchar('ICON', { length: 30 }).notNull(),
  timeOfDay: varchar('TIME_OF_DAY', { length: 10 })
    .$type<TimeOfDay>()
    .notNull(),
  frequency: varchar('FREQUENCY', { length: 10 }).$type<Frequency>().notNull(),
  // 'weekdays': 1 (Monday) to 7 (Sunday)
  weekdays: json('WEEKDAYS').$type<number[]>().notNull(),
  // 'weekly': times a week; 'interval': every so many days
  every: int('EVERY').default(1).notNull(),
  startDay: date('START_DAY', { mode: 'string' }).notNull(),
  // How many times on a day before it's done (8 glasses); 1: yes or no
  target: int('TARGET').default(1).notNull(),
  unit: varchar('UNIT', { length: 20 }),
  reminderTime: time('REMINDER_TIME'),
  // Done by itself by a workout of this type, or by finishing this routine
  sport: varchar('SPORT', { length: 50 }),
  routineId: bigint('ROUTINE_ID', { mode: 'number' }).references(
    () => routine.id,
    { onDelete: 'set null' },
  ),
  archived: tinyint('ARCHIVED').default(0).notNull(),
  createdAt: createdAt(),
});

export const habitLog = mysqlTable(
  'habit_log',
  {
    id: key(),
    userId: owner(),
    habitId: bigint('HABIT_ID', { mode: 'number' })
      .notNull()
      .references(() => habit.id, { onDelete: 'cascade' }),
    day: day(),
    count: int('COUNT').notNull(),
  },
  (table) => [
    unique('idx_habit_log_day').on(table.habitId, table.day),
    index('idx_habit_log_user_day').on(table.userId, table.day),
  ],
);

export const checkin = mysqlTable(
  'checkin',
  {
    id: key(),
    userId: owner(),
    day: day(),
    time: time('TIME').notNull(),
    moment: varchar('MOMENT', { length: 10 }).$type<CheckinMoment>().notNull(),
    mood: tinyint('MOOD').notNull(),
    // Empty after a one-tap check-in
    energy: tinyint('ENERGY'),
    // Feelings (anxious, calm...) and what played a part (late caffeine...)
    tags: json('TAGS').$type<string[]>().notNull(),
    note: text('NOTE'),
  },
  (table) => [index('idx_checkin_user_day').on(table.userId, table.day)],
);

// The night that ended on this day
export const sleep = mysqlTable(
  'sleep',
  {
    id: key(),
    userId: owner(),
    day: day(),
    bedtime: time('BEDTIME'),
    wakeTime: time('WAKE_TIME'),
    // Garmin's, copied by hand
    score: int('SCORE'),
    rested: tinyint('RESTED'),
  },
  (table) => [unique('idx_sleep_user_day').on(table.userId, table.day)],
);

export interface Priority {
  text: string;
  done: boolean;
}

// The day's three priorities (morning) and how it went (evening)
export const dayPlan = mysqlTable(
  'day_plan',
  {
    id: key(),
    userId: owner(),
    day: day(),
    priorities: json('PRIORITIES').$type<Priority[]>().notNull(),
    // Not in use any more: copied to the journal, as that evening's entry
    review: text('REVIEW'),
  },
  (table) => [unique('idx_day_plan_user_day').on(table.userId, table.day)],
);

export const journal = mysqlTable(
  'journal',
  {
    id: key(),
    userId: owner(),
    day: day(),
    // Empty when it isn't known: from before the journal had times
    time: time('TIME'),
    // Written in the morning or evening routine, one of each a day, or in between
    moment: varchar('MOMENT', { length: 10 }).$type<CheckinMoment>().notNull(),
    text: text('TEXT').notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('idx_journal_user_day').on(table.userId, table.day)],
);

const nutrition = () => ({
  kcal: int('KCAL'),
  protein: int('PROTEIN'),
  carbs: int('CARBS'),
  fat: int('FAT'),
});

export const meal = mysqlTable(
  'meal',
  {
    id: key(),
    userId: owner(),
    day: day(),
    time: time('TIME').notNull(),
    kind: varchar('KIND', { length: 10 }).$type<MealKind>().notNull(),
    description: varchar('DESCRIPTION', { length: 500 }).notNull(),
    ...nutrition(),
    hungerBefore: tinyint('HUNGER_BEFORE'),
    fullnessAfter: tinyint('FULLNESS_AFTER'),
    energyAfter: tinyint('ENERGY_AFTER'),
    moodAfter: tinyint('MOOD_AFTER'),
    context: varchar('CONTEXT', { length: 10 }).$type<MealContext>(),
    rushed: tinyint('RUSHED').default(0).notNull(),
  },
  (table) => [index('idx_meal_user_day').on(table.userId, table.day)],
);

export const savedMeal = mysqlTable('saved_meal', {
  id: key(),
  userId: owner(),
  kind: varchar('KIND', { length: 10 }).$type<MealKind>().notNull(),
  description: varchar('DESCRIPTION', { length: 500 }).notNull(),
  ...nutrition(),
});

export const water = mysqlTable(
  'water',
  {
    id: key(),
    userId: owner(),
    day: day(),
    ml: int('ML').notNull(),
  },
  (table) => [unique('idx_water_user_day').on(table.userId, table.day)],
);

export const workout = mysqlTable(
  'workout',
  {
    id: key(),
    userId: owner(),
    // running, cycling, walking, football or a name of your own
    type: varchar('TYPE', { length: 50 }).notNull(),
    day: day(),
    time: time('TIME').notNull(),
    minutes: int('MINUTES').notNull(),
    distanceKm: decimal('DISTANCE_KM', {
      precision: 6,
      scale: 2,
      mode: 'number',
    }),
    intensity: varchar('INTENSITY', { length: 10 }).$type<Intensity>(),
    feelingBefore: tinyint('FEELING_BEFORE'),
    feelingAfter: tinyint('FEELING_AFTER'),
    // Football: training or match
    footballKind: varchar('FOOTBALL_KIND', { length: 10 }),
    notes: text('NOTES'),
    // Set for what came from Strava: never sent to the AI
    stravaId: varchar('STRAVA_ID', { length: 30 }),
    heartRate: int('HEART_RATE'),
    elevation: int('ELEVATION'),
  },
  (table) => [
    index('idx_workout_user_day').on(table.userId, table.day),
    unique('idx_workout_strava').on(table.userId, table.stravaId),
  ],
);

export const stravaAccount = mysqlTable('strava_account', {
  userId: bigint('USER_ID', { mode: 'number' })
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: varchar('ACCESS_TOKEN', { length: 255 }).notNull(),
  refreshToken: varchar('REFRESH_TOKEN', { length: 255 }).notNull(),
  // Seconds since 1970
  expiresAt: int('EXPIRES_AT').notNull(),
  syncedAt: timestamp('SYNCED_AT', { mode: 'string' }),
});

// Your own tasks and time blocks; Google's appointments aren't stored
export const plannerItem = mysqlTable(
  'planner_item',
  {
    id: key(),
    userId: owner(),
    title: varchar('TITLE', { length: 200 }).notNull(),
    day: day(),
    // Empty: a task for some time that day
    startTime: time('START_TIME'),
    endTime: time('END_TIME'),
    notes: text('NOTES'),
    done: tinyint('DONE').default(0).notNull(),
    // For its colour; empty: worked out from the title (planner/topic.ts)
    topic: varchar('TOPIC', { length: 10 }).$type<PlannerTopic>(),
    // Who it's with; empty: the friends named in the title
    friendIds: json('FRIEND_IDS').$type<number[]>(),
  },
  (table) => [index('idx_planner_user_day').on(table.userId, table.day)],
);

export const friend = mysqlTable('friend', {
  id: key(),
  userId: owner(),
  name: varchar('NAME', { length: 100 }).notNull(),
  group: varchar('GROUP_NAME', { length: 50 }),
  // Only seen together with that group: never suggested on their own
  withGroup: tinyint('WITH_GROUP').default(0).notNull(),
  // How often you'd like to see them, in days; empty: no target
  everyDays: int('EVERY_DAYS'),
  // The year may be made up: only day and month count
  birthday: date('BIRTHDAY', { mode: 'string' }),
  // Filled in by hand; a hangout after it counts instead
  seenOn: date('SEEN_ON', { mode: 'string' }),
  notes: text('NOTES'),
  // Out of the picture for now: kept, but nothing asks about them
  inactive: tinyint('INACTIVE').default(0).notNull(),
  // The name of the file
  photo: varchar('PHOTO', { length: 100 }),
  createdAt: createdAt(),
});

export const hangout = mysqlTable(
  'hangout',
  {
    id: key(),
    userId: owner(),
    day: day(),
    kind: varchar('KIND', { length: 10 }).$type<HangoutKind>().notNull(),
    activity: varchar('ACTIVITY', { length: 200 }),
    feeling: tinyint('FEELING'),
    note: text('NOTE'),
    // Added by ticking this off in the planner
    plannerItemId: bigint('PLANNER_ITEM_ID', { mode: 'number' }).references(
      () => plannerItem.id,
      { onDelete: 'set null' },
    ),
  },
  (table) => [index('idx_hangout_user_day').on(table.userId, table.day)],
);

export const hangoutFriend = mysqlTable(
  'hangout_friend',
  {
    hangoutId: bigint('HANGOUT_ID', { mode: 'number' })
      .notNull()
      .references(() => hangout.id, { onDelete: 'cascade' }),
    friendId: bigint('FRIEND_ID', { mode: 'number' })
      .notNull()
      .references(() => friend.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.hangoutId, table.friendId] })],
);

export interface GuideStep {
  text: string;
  // With a timer in guided mode
  seconds: number | null;
}

export const guideEntry = mysqlTable('guide_entry', {
  id: key(),
  userId: owner(),
  type: varchar('TYPE', { length: 10 }).$type<GuideType>().notNull(),
  title: varchar('TITLE', { length: 150 }).notNull(),
  body: text('BODY'),
  steps: json('STEPS').$type<GuideStep[]>().notNull(),
  tags: json('TAGS').$type<string[]>().notNull(),
  source: varchar('SOURCE', { length: 10 }).$type<GuideSource>().notNull(),
  sourceUrl: varchar('SOURCE_URL', { length: 500 }),
  createdAt: createdAt(),
});

// Every time it was used, and how much it helped
export const guideUse = mysqlTable(
  'guide_use',
  {
    id: key(),
    userId: owner(),
    entryId: bigint('ENTRY_ID', { mode: 'number' })
      .notNull()
      .references(() => guideEntry.id, { onDelete: 'cascade' }),
    day: day(),
    feeling: varchar('FEELING', { length: 50 }),
    helped: tinyint('HELPED').notNull(),
  },
  (table) => [index('idx_guide_use_entry').on(table.entryId)],
);

export interface Suggestion {
  // Yours when it has an id; else new, from the source
  guideId: number | null;
  title: string;
  why: string;
  steps: GuideStep[];
  tags: string[];
  sourceUrl: string | null;
}

export interface Proposal {
  type: GuideType;
  title: string;
  body: string;
  steps: GuideStep[];
  tags: string[];
  source: GuideSource;
}

/** Something saved again, or deleted when there are no values. */
export interface ChatStep {
  kind: string;
  key: {
    id?: number | null;
    day?: string;
    habitId?: number;
    routineId?: number;
    lettingGoId?: number;
    // The planner items of a day planned at once
    ids?: number[];
  };
  values?: Record<string, unknown>;
}

// What the assistant did in the app, or wants to delete
export interface ChatAction {
  label: string;
  title: string;
  detail: string;
  // A whole day: what is on it
  lines?: string[];
  // The webapp's screen it's on
  path: string;
  // asked: waits for your tap
  state: 'done' | 'undone' | 'asked' | 'deleted';
  // What undoes it, or what your tap does; none when there's nothing left
  step: ChatStep | null;
}

export interface ChatData {
  actions?: ChatAction[];
  // A screen for what only you can do, like your password
  goTo?: string | null;
  // The crisis card is shown with it
  crisis?: boolean;
  suggestions?: Suggestion[];
  proposals?: Proposal[];
  // The name of the photo or file sent along (never kept itself)
  attachment?: string;
}

export const chatMessage = mysqlTable(
  'chat_message',
  {
    id: key(),
    userId: owner(),
    role: varchar('ROLE', { length: 10 })
      .$type<'user' | 'assistant'>()
      .notNull(),
    content: text('CONTENT').notNull(),
    data: json('DATA').$type<ChatData>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('idx_chat_message_user').on(table.userId, table.id)],
);

// What you want to reach. A goal can be part of one that takes longer
export const goal = mysqlTable('goal', {
  id: key(),
  userId: owner(),
  title: varchar('TITLE', { length: 200 }).notNull(),
  term: varchar('TERM', { length: 6 }).$type<GoalTerm>().notNull(),
  goalId: bigint('GOAL_ID', { mode: 'number' }).references(
    (): AnyMySqlColumn => goal.id,
    { onDelete: 'set null' },
  ),
  // One of the areas in the settings
  areaId: varchar('AREA_ID', { length: 36 }),
  why: text('WHY'),
  // When you'd like to be there
  day: date('DAY', { mode: 'string' }),
  doneDay: date('DONE_DAY', { mode: 'string' }),
  createdAt: createdAt(),
});

// Something to do or to be reminded of; what takes a set part of a day is in
// the planner
export const todo = mysqlTable('todo', {
  id: key(),
  userId: owner(),
  title: varchar('TITLE', { length: 200 }).notNull(),
  goalId: bigint('GOAL_ID', { mode: 'number' }).references(() => goal.id, {
    onDelete: 'set null',
  }),
  // Null: that of its goal
  term: varchar('TERM', { length: 6 }).$type<GoalTerm>(),
  // Null: that of its goal
  areaId: varchar('AREA_ID', { length: 36 }),
  notes: text('NOTES'),
  // To be done by
  day: date('DAY', { mode: 'string' }),
  // When to be reminded on that day
  time: time('TIME'),
  doneDay: date('DONE_DAY', { mode: 'string' }),
  createdAt: createdAt(),
});

// A list you made in Notes; what's on it is in `idea`, with "n" and its id
export const noteList = mysqlTable('note_list', {
  id: key(),
  userId: owner(),
  name: varchar('NAME', { length: 50 }).notNull(),
  // Its colour
  tone: varchar('TONE', { length: 10 }).$type<NoteTone>().notNull(),
  createdAt: createdAt(),
});

// What's on the lists in Notes: ideas for the app itself, what to read, and your own
export const idea = mysqlTable('idea', {
  id: key(),
  userId: owner(),
  list: varchar('LIST', { length: 10 })
    .$type<ListKey>()
    .default('ideas')
    .notNull(),
  // In your own words
  category: varchar('CATEGORY', { length: 50 }),
  title: varchar('TITLE', { length: 500 }).notNull(),
  done: tinyint('DONE').default(0).notNull(),
  createdAt: createdAt(),
});

// Something you're letting go of, like alcohol
export const quit = mysqlTable('quit', {
  id: key(),
  userId: owner(),
  name: varchar('NAME', { length: 100 }).notNull(),
  startDay: date('START_DAY', { mode: 'string' }).notNull(),
  // Why, and what to do instead: shown when an urge comes up
  reason: text('REASON'),
  plan: text('PLAN'),
  // Off: only under Track, for who looks along at your screen
  onToday: tinyint('ON_TODAY').default(1).notNull(),
  archived: tinyint('ARCHIVED').default(0).notNull(),
  createdAt: createdAt(),
});

export const quitLog = mysqlTable(
  'quit_log',
  {
    id: key(),
    userId: owner(),
    quitId: bigint('QUIT_ID', { mode: 'number' })
      .notNull()
      .references(() => quit.id, { onDelete: 'cascade' }),
    kind: varchar('KIND', { length: 10 }).$type<QuitLogKind>().notNull(),
    day: day(),
    time: time('TIME').notNull(),
    // How strong the urge was
    strength: tinyint('STRENGTH'),
    triggers: json('TRIGGERS').$type<string[]>().notNull(),
    note: text('NOTE'),
  },
  (table) => [index('idx_quit_log_quit_day').on(table.quitId, table.day)],
);

export const notification = mysqlTable(
  'notification',
  {
    id: key(),
    userId: owner(),
    type: varchar('TYPE', { length: 10 }).$type<NotificationType>().notNull(),
    // What it's about ("habit-3-2026-12-27"), so it's never sent twice
    key: varchar('NOTIFICATION_KEY', { length: 80 }).notNull(),
    day: day(),
    title: varchar('TITLE', { length: 150 }).notNull(),
    body: text('BODY').notNull(),
    // The webapp's screen it opens
    path: varchar('PATH', { length: 200 }).notNull(),
    read: tinyint('READ').default(0).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    unique('idx_notification_key').on(table.userId, table.key),
    index('idx_notification_user_day').on(table.userId, table.day),
  ],
);

export interface AdviceStep {
  title: string;
  // From their own week
  why: string;
  how: string[];
  // The smallest version that still counts
  onABadDay: string;
  // To put it in the planner with a tap; 1 is Monday
  plan: {
    title: string;
    weekday: number;
    startTime: string;
    minutes: number;
  } | null;
}

export interface Advice {
  // The one thing that would help most, and why
  focus: string;
  steps: AdviceStep[];
  // What works already
  keep: string;
  // To think about, or to bring to the therapist
  question: string;
}

// What the AI made of a week
export interface ReportData {
  // Something in it points to danger: the numbers to call are shown with it
  crisis: boolean;
  headline: string;
  summary: string;
  good: string[];
  hard: string[];
  // What went together
  links: string[];
  advice?: Advice;
  // Only in the first ones, from before there was more advice
  next?: string[];
}

export const weeklyReport = mysqlTable(
  'weekly_report',
  {
    id: key(),
    userId: owner(),
    // The Monday it starts
    day: day(),
    data: json('DATA').$type<ReportData>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [unique('idx_weekly_report_user_day').on(table.userId, table.day)],
);

export const pushSubscription = mysqlTable('push_subscription', {
  id: key(),
  userId: owner(),
  endpoint: varchar('ENDPOINT', { length: 700 }).notNull().unique(),
  p256dh: varchar('P256DH', { length: 255 }).notNull(),
  auth: varchar('AUTH', { length: 255 }).notNull(),
});
