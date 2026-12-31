import { type ChatAction } from '../drizzle/schema.types';
import { type Values } from './kinds.service';

/** Tools that are only there when a message needs them (tools.ts). */
export const TOOL_GROUPS = ['planning', 'manage', 'settings'] as const;
export type ToolGroup = (typeof TOOL_GROUPS)[number];

/** One message, while the assistant works on it. */
export interface Turn {
  userId: number;
  /** What they wrote */
  asked: string;
  /** Filled while it works, so nothing it did goes unseen when it fails */
  actions: ChatAction[];
  /** What it did before in this conversation */
  earlier: ChatAction[];
  open: Set<ToolGroup>;
  /**
   * Once it looked at the days to plan. `hidden`: what was added after the
   * draft was shown. `plan`: what it planned.
   */
  planning?: { hidden: number[]; plan?: Values };
}
