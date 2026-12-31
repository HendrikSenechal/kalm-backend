import { type Tool } from '@anthropic-ai/sdk/resources/messages';
import { z } from 'zod';
import { PlanDays, Range } from '../planning/plan-days';
import { KIND_NAMES, type KindName, kindShape } from './actions.kinds';
import { TOOL_GROUPS, type ToolGroup } from './turn';

// The tools the assistant works with

const Day = z.string().describe('YYYY-MM-DD');

// Only what can be deleted on its own screen too
const REMOVABLE = [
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
  'favourite_meal',
  'workout',
  'friend',
  'hangout',
  'guide',
  'letting_go',
  'letting_go_log',
] as const satisfies readonly KindName[];

export const Look = z.object({
  what: z
    .enum([...KIND_NAMES, 'report', 'missing', 'progress'])
    .describe(
      'report: their weekly report. missing: what a good week still lacks. progress: all they track next to its goal, this week and before. The others are what the save tools save',
    ),
  from: Day.optional().describe('For what has days; a week ago when left out'),
  to: Day.optional().describe('Two weeks from now when left out'),
});

export const Remove = z.object({
  what: z.enum(REMOVABLE),
  ids: z.array(z.number()).describe('All of them at once: one tap is enough'),
  lettingGoId: z.number().optional().describe('Only for letting_go_log'),
});

export const Undo = z.object({
  ref: z.string().optional().describe('Of the change, in <changes>'),
  rearrangedDay: Day.optional().describe(
    'Instead of ref: puts back what the app itself last moved on that planned day',
  ),
});

export const WriteReport = z.object({
  week: z.enum(['this', 'last']).describe('this: the week so far'),
});

export const MoreTools = z.object({ group: z.enum(TOOL_GROUPS) });

const inputSchema = (shape: z.ZodType) => {
  const { $schema: _SCHEMA, ...schema } = z.toJSONSchema(shape);
  return { ...schema, type: 'object' as const };
};

const saveTool = (name: KindName): Tool => {
  const { about, key, shape, short = {} } = kindShape(name);
  return {
    name: `save_${name}`,
    description: about,
    input_schema: inputSchema(
      z.object({ ...key, ...z.object({ ...shape, ...short }).partial().shape }),
    ),
  };
};

// Most messages need none of these: every tool that's sent along makes an
// answer slower, and a small AI pick the wrong one more often
const GROUPED: Record<string, ToolGroup> = {
  know_them: 'planning',
  plan_days: 'planning',
  save_planned_day: 'planning',
  save_habit: 'manage',
  save_routine: 'manage',
  save_friend: 'manage',
  save_guide: 'manage',
  save_letting_go: 'manage',
  save_note_list: 'manage',
  save_favourite_meal: 'manage',
  write_report: 'manage',
  save_settings: 'settings',
  save_calendar: 'settings',
  save_profile: 'settings',
};

export const TOOLS: Tool[] = [
  {
    name: 'look',
    description:
      'Reads what is in the app, with the ids needed to change it. "plan" also gives when their own calendars, like a work schedule, are busy.',
    input_schema: inputSchema(Look),
  },
  ...KIND_NAMES.map(saveTool),
  {
    name: 'delete',
    description:
      'Asks them to confirm deleting something: it is only gone after their tap.',
    input_schema: inputSchema(Remove),
  },
  {
    name: 'undo',
    description:
      'Puts back something you changed earlier in this conversation, exactly as it was, or what the app rearranged on a planned day.',
    input_schema: inputSchema(Undo),
  },
  {
    name: 'more_tools',
    description:
      'Gives the tools for: planning (plan whole days or a week, and whether a day counts as planned), manage (add or change a habit, routine, friend, guide book entry, something they let go of, a list in Notes or a favourite meal, and write the weekly report), settings (everything in the settings: targets, bedtimes, a good week, notifications, pauses, areas, about them, colours, their name). Only when you need one you do not have.',
    input_schema: inputSchema(MoreTools),
  },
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
    name: 'write_report',
    description:
      'Writes the weekly report. It takes a minute: they get a notification when it is there.',
    input_schema: inputSchema(WriteReport),
  },
];

/** The names of the tools it has now. */
export const openTools = (open: Set<ToolGroup>): string[] =>
  TOOLS.map(({ name }) => name).filter(
    (name) => !GROUPED[name] || open.has(GROUPED[name]),
  );

// What a message is about, in English or Dutch. A miss costs one more step,
// as it can still ask for the group
const ABOUT: Record<ToolGroup, RegExp> = {
  planning:
    /\b(?:(?:re)?plan(?:ned|ning|nen|t)?|re?schedule|back on track|easier day|free day|vrije dag|rearrange)\b/i,
  manage:
    /\b(?:habits?|gewoontes?|routines?|steps?|stap(?:pen)?|friends?|vriend(?:en|in)?|guide ?book|methods?|let(?:ting)? go|quit|stop(?:pen|ping)?|lists?|lijst(?:je|en)?|favou?rites?|favoriet\w*|reports?|rapport|every ?day|daily|elke dag|dagelijks)\b/i,
  settings:
    /\b(?:settings?|instelling\w*|targets?|doel|notifications?|meldingen|push|bed ?time|wake|wind[- ]?down|pauze|pause|holidays?|vakantie|areas?|contacts?|about me|remember|onthou\w*|my name|call me|weigh\w*|height|birthday|verjaardag|allerg\w*|vegeta\w*|vegan|diet|moved to|dark|light mode|colou?rs?|kleur\w*|calendars?|times a week|good week|firm\w*|gentler|unwind|goal text|every ?day|always|usual\w*)\b/i,
};

export const groupsFor = (text: string): ToolGroup[] =>
  TOOL_GROUPS.filter((group) => ABOUT[group].test(text));
