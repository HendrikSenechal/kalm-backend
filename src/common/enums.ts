// The fixed lists of the app; the webapp mirrors them (src/lib/options.js)

// Who someone to call is, for what they're the right one
export const CONTACT_KINDS = [
  'friend',
  'family',
  'therapist',
  'helpline',
] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

export const COLOR_MODES = ['light', 'dark', 'system'] as const;
export type ColorMode = (typeof COLOR_MODES)[number];

export const TIMES_OF_DAY = [
  'morning',
  'afternoon',
  'evening',
  'anytime',
] as const;
export type TimeOfDay = (typeof TIMES_OF_DAY)[number];

// daily; on some weekdays; a number of times a week; every so many days
export const FREQUENCIES = ['daily', 'weekdays', 'weekly', 'interval'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/** The notes that are always there: for the app itself, and to read. */
export const LISTS = { ideas: 'App ideas', reading: 'Reading list' } as const;
/** One of those, or "n12" for a list of your own. */
export type ListKey = keyof typeof LISTS | `n${number}`;
export const NOTE_TONES = [
  'yellow',
  'amber',
  'orange',
  'red',
  'salmon',
  'lilac',
  'purple',
  'blue',
  'peacock',
  'teal',
  'green',
  'mint',
] as const;
export type NoteTone = (typeof NOTE_TONES)[number];

export const CHECKIN_MOMENTS = ['morning', 'evening', 'other'] as const;
export type CheckinMoment = (typeof CHECKIN_MOMENTS)[number];

export const MEAL_KINDS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type MealKind = (typeof MEAL_KINDS)[number];

export const MEAL_CONTEXTS = ['home', 'takeaway', 'out'] as const;
export type MealContext = (typeof MEAL_CONTEXTS)[number];

export const INTENSITIES = ['easy', 'moderate', 'hard'] as const;
export type Intensity = (typeof INTENSITIES)[number];

export const HANGOUT_KINDS = ['in_person', 'call'] as const;
export type HangoutKind = (typeof HANGOUT_KINDS)[number];

export const GUIDE_TYPES = [
  'method',
  'exercise',
  'insight',
  'trigger',
] as const;
export type GuideType = (typeof GUIDE_TYPES)[number];

export const GUIDE_SOURCES = [
  'me',
  'file',
  'photo',
  'voice',
  'therapist',
  'website',
] as const;
export type GuideSource = (typeof GUIDE_SOURCES)[number];

// An urge you noticed, a time it happened anyway, or a day you said was free
export const QUIT_LOG_KINDS = ['urge', 'slip', 'free'] as const;
export type QuitLogKind = (typeof QUIT_LOG_KINDS)[number];

// Days, weeks and months: the shortest first
export const GOAL_TERMS = ['short', 'medium', 'long'] as const;
export type GoalTerm = (typeof GOAL_TERMS)[number];
export const takesLonger = (one: GoalTerm, other: GoalTerm) =>
  GOAL_TERMS.indexOf(one) > GOAL_TERMS.indexOf(other);

// How firm the assistant may get at most; it always starts gentle
export const TONES = ['gentle', 'balanced', 'direct'] as const;
export type Tone = (typeof TONES)[number];

const NOTIFICATION_TYPES = [
  'checkin',
  'habit',
  'winddown',
  // The same, when bedtime keeps slipping
  'sleep',
  // The one for Garmin runs out
  'key',
  'todo',
  'pattern',
  'weekly',
  'friend',
  'birthday',
  'milestone',
  'food',
  'lettinggo',
  'report',
  'planned',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

// The only ones that reach your phone, once a day each (the report once a
// week); the rest wait in the app
export const PUSHED: NotificationType[] = [
  'checkin',
  'food',
  'lettinggo',
  'sleep',
  'key',
  'report',
];

/** The planner's colours: green, orange, red, purple and blue. */
export type PlanGroup = 'work' | 'sport' | 'friends' | 'journal' | 'personal';

/** Google Calendar's own colours, as in its menu (the webapp has the codes). */
export const CALENDAR_COLORS = [
  'radicchio',
  'tangerine',
  'citron',
  'basil',
  'blueberry',
  'grape',
  'cherry',
  'pumpkin',
  'avocado',
  'eucalyptus',
  'lavender',
  'cocoa',
  'tomato',
  'mango',
  'pistachio',
  'peacock',
  'wisteria',
  'graphite',
  'flamingo',
  'banana',
  'sage',
  'cobalt',
  'amethyst',
  'birch',
] as const;
export type CalendarColor = (typeof CALENDAR_COLORS)[number];
export const DEFAULT_CALENDAR_COLOR: CalendarColor = 'peacock';

/** Where a block comes, next to an appointment of a calendar */
export const BLOCK_PLACES = ['before', 'after'] as const;
export type BlockPlace = (typeof BLOCK_PLACES)[number];

// What something in the planner is about; the webapp has a colour for each
export const PLANNER_TOPICS = [
  'goal',
  'todo',
  'habit',
  'sport',
  'friends',
  'meal',
  'calm',
  'free',
  'other',
  // What you choose yourself, for its colour
  'work',
  'journal',
  'personal',
] as const;
export type PlannerTopic = (typeof PLANNER_TOPICS)[number];
