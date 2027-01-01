import {
  type ContactKind,
  type GuideSource,
  type GuideType,
  type BlockPlace,
  type CalendarColor,
  type Tone,
} from '../common/enums';

// What the JSON columns of the tables hold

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
  // The last day your key for Garmin works; null: not known, no warnings
  garminKeyExpires: string | null;
  // Shown in the planner and planned around, by their secret iCal links
  calendars: Calendar[];
  calendarBlocks: CalendarBlock[];
}

export interface RoutineStep {
  id: string;
  name: string;
  minutes: number | null;
}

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

export interface Priority {
  text: string;
  done: boolean;
}

export interface GuideStep {
  text: string;
  // With a timer in guided mode
  seconds: number | null;
}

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
    // What has no id: a fixed moment, or a calendar
    name?: string;
    // The planner items of a day planned at once, or several to delete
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
