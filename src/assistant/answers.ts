import type Anthropic from '@anthropic-ai/sdk';
import { type z } from 'zod';
import { type GuideSource } from '../common/enums';
import { type chatMessage } from '../drizzle/schema';
import {
  type ChatData,
  type GuideStep,
  type Proposal,
  type Suggestion,
} from '../drizzle/schema.types';
import { matchGuide } from '../guide/guide.match';
import { type GuideService } from '../guide/guide.service';
import { type ResultOf } from '../types/result-of';
import { type Attachment, toBlock } from '../ai/ai.service';
import { type Proposals, type Reply } from './assistant.prompt';
import { CRISIS_REPLY } from './crisis';

// What is said in the chat, made safe to show and keep

export type Guide = ResultOf<GuideService['getAll']>;
export type Answer = { content: string; data: ChatData };

// What the webapp needs; how to undo something stays here
export const toMessage = ({
  userId: _USER,
  createdAt,
  data: { actions, ...data },
  ...row
}: typeof chatMessage.$inferSelect) => ({
  ...row,
  data: {
    ...data,
    ...(actions && {
      actions: actions.map(({ step: _STEP, ...action }) => action),
    }),
  },
  createdAt: `${createdAt.replace(' ', 'T')}Z`,
});

export const CRISIS: Answer = { content: CRISIS_REPLY, data: { crisis: true } };

export const toContent = (
  text: string,
  file?: Attachment,
): Anthropic.ContentBlockParam[] => [
  ...(file ? [toBlock(file)] : []),
  { type: 'text', text },
];

const toSteps = (steps: GuideStep[]): GuideStep[] =>
  steps
    .filter(({ text }) => text.trim())
    .slice(0, 30)
    .map(({ text, seconds }) => ({
      text: text.trim().slice(0, 500),
      seconds:
        seconds === null
          ? null
          : Math.min(3600, Math.max(5, Math.round(seconds))),
    }));

const toTags = (tags: string[]) =>
  tags
    .map((tag) => tag.trim().toLowerCase().slice(0, 40))
    .filter(Boolean)
    .slice(0, 10);

export function toProposals(
  proposals: z.infer<typeof Proposals>['proposals'],
  file?: Attachment,
): Proposal[] {
  const source: GuideSource = !file
    ? 'me'
    : file.mimetype.startsWith('image/')
      ? 'photo'
      : 'file';
  return proposals.slice(0, 10).map((proposal) => ({
    type: proposal.type,
    title: proposal.title.slice(0, 150),
    body: proposal.body.slice(0, 10000),
    steps: toSteps(proposal.steps),
    tags: toTags(proposal.tags),
    source,
  }));
}

const fromEntry = (entry: Guide[number], why: string): Suggestion => ({
  guideId: entry.id,
  title: entry.title,
  why,
  steps: entry.steps,
  tags: entry.tags,
  sourceUrl: null,
});

// Yours as they are in the guide book; new ones only from a page that was
// really found
export function toSuggestions(
  suggestions: z.infer<typeof Reply>['suggestions'],
  guide: Guide,
  urls: string[],
): Suggestion[] {
  return suggestions.slice(0, 3).flatMap((suggestion) => {
    if (suggestion.guideId !== null) {
      const entry = guide.find(({ id }) => id === suggestion.guideId);
      return entry ? [fromEntry(entry, suggestion.why.slice(0, 500))] : [];
    }
    if (!suggestion.sourceUrl || !urls.includes(suggestion.sourceUrl)) {
      return [];
    }
    return [
      {
        guideId: null,
        title: suggestion.title.slice(0, 150),
        why: suggestion.why.slice(0, 500),
        steps: toSteps(suggestion.steps),
        tags: toTags(suggestion.tags),
        sourceUrl: suggestion.sourceUrl,
      },
    ];
  });
}

/** The answer without AI: what fits in the guide book. */
export function fromGuide(
  text: string,
  guide: Guide,
  reason: 'no-key' | 'failed' | 'declined',
): Answer {
  const suggestions = matchGuide(guide, text).map((entry) =>
    fromEntry(
      entry,
      entry.helped === null
        ? "You haven't tried this one yet."
        : `It helped you ${entry.helped.toFixed(1)} out of 5 before.`,
    ),
  );
  const why = {
    'no-key': '',
    failed: "I can't think along right now, but your guide book is here. ",
    declined: "I can't help with that one myself. ",
  }[reason];
  const content = suggestions.length
    ? `${why}Thank you for telling me. This is what your guide book has for it:`
    : guide.length
      ? `${why}I couldn't find anything in your guide book for this. Try naming the feeling, like "anxious" or "can't sleep".`
      : `${why}Your guide book is still empty. Add a method that helps you, and I can bring it up when you need it.`;
  return { content, data: { suggestions } };
}
