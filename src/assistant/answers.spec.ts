import {
  fromGuide,
  type Guide,
  toMessage,
  toProposals,
  toSuggestions,
} from './answers';

const entry = {
  id: 4,
  type: 'method',
  uses: 4,
  title: 'Breathe out slowly',
  body: '',
  steps: [{ text: 'Breathe in', seconds: 4 }],
  tags: ['anxious'],
  helped: 4.25,
} as unknown as Guide[number];

const suggestion = {
  guideId: null,
  title: 'New one',
  why: 'Because',
  steps: [
    { text: ' Sit down ', seconds: 1 },
    { text: ' ', seconds: null },
  ],
  tags: [' Calm ', ''],
  sourceUrl: 'https://www.nhs.uk/a',
};

it('suggests something new only from a page that was found', () => {
  expect(toSuggestions([suggestion], [], [])).toEqual([]);
  expect(toSuggestions([suggestion], [], [suggestion.sourceUrl])).toEqual([
    {
      ...suggestion,
      // Cleaned up: no empty steps or tags, at least five seconds
      steps: [{ text: 'Sit down', seconds: 5 }],
      tags: ['calm'],
    },
  ]);
});

it('shows its own entry as it is in the guide book', () => {
  const own = { ...suggestion, guideId: 4, title: 'Made up' };
  expect(toSuggestions([own], [entry], [])).toMatchObject([
    { guideId: 4, title: 'Breathe out slowly', steps: entry.steps },
  ]);
  expect(toSuggestions([{ ...own, guideId: 9 }], [entry], [])).toEqual([]);
});

it('knows where a proposal came from', () => {
  const proposal = {
    type: 'method' as const,
    title: 'Walk',
    body: '',
    steps: [],
    tags: [],
  };
  const file = (mimetype: string) => ({ mimetype, buffer: Buffer.alloc(0) });
  const sourceOf = (one?: ReturnType<typeof file>) =>
    toProposals([proposal], one as never)[0].source;
  expect(sourceOf()).toBe('me');
  expect(sourceOf(file('image/png'))).toBe('photo');
  expect(sourceOf(file('application/pdf'))).toBe('file');
});

it('answers from the guide book without AI', () => {
  const { data } = fromGuide('I feel anxious', [entry], 'no-key');
  expect(data.suggestions).toMatchObject([
    { guideId: 4, why: 'It helped you 4.3 out of 5 before.' },
  ]);
  expect(fromGuide('x', [], 'failed').content).toMatch(/still empty/);
});

it('never sends how to undo something to the webapp', () => {
  const message = toMessage({
    id: 1,
    userId: 1,
    role: 'assistant',
    content: 'Done',
    createdAt: '2027-03-10 08:00:00',
    data: {
      actions: [
        {
          label: 'Planned',
          title: 'Walk',
          state: 'done',
          step: { kind: 'plan', key: { id: 3 } },
        },
      ],
    },
  } as never);
  expect(message.data.actions).toEqual([
    { label: 'Planned', title: 'Walk', state: 'done' },
  ]);
  expect(message.createdAt).toBe('2027-03-10T08:00:00Z');
});
