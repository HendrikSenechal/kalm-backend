import { KIND_NAMES } from './actions.kinds';
import { changed, describeAction, merge } from './actions.rules';
import { TOOLS } from './tools';

describe('merge', () => {
  it('changes groups field by field and lists as a whole', () => {
    const old = { a: { x: 1, y: { z: 2, q: 3 } }, list: [1, 2], keep: true };
    expect(merge(old, { a: { y: { z: 9 } }, list: [3] })).toEqual({
      a: { x: 1, y: { z: 9, q: 3 } },
      list: [3],
      keep: true,
    });
    expect(old.a.y.z).toBe(2);
  });

  it('can clear something, and skips what was left out', () =>
    expect(merge({ a: 1, b: 2 }, { a: null, b: undefined })).toEqual({
      a: null,
      b: 2,
    }));
});

describe('describeAction', () => {
  it('says what and when, and opens that day', () =>
    expect(
      describeAction(
        'plan',
        {
          title: 'work on my thesis',
          day: '2026-12-28',
          startTime: '13:00',
          endTime: '16:00',
        },
        { title: 'work on my thesis' },
        true,
        {},
      ),
    ).toEqual({
      label: 'Added: plan',
      title: 'Work on my thesis',
      detail: 'Mon 28 Dec, 13:00 – 16:00',
      path: '/plan?day=2026-12-28',
    }));

  it('spells out a change to the settings', () =>
    expect(
      describeAction(
        'settings',
        {},
        { pushes: { evening: '22:30', lettingGo: null }, maxTone: 'gentle' },
        false,
        {},
      ).title,
    ).toBe('Evening 22:30, letting go off, max tone gentle'));
});

it('has a tool to save each kind, and seven others', () => {
  expect(TOOLS).toHaveLength(KIND_NAMES.length + 7);
  for (const { name, input_schema } of TOOLS) {
    expect(name).toMatch(/^[a-z_]{1,64}$/);
    expect(input_schema.type).toBe('object');
  }
});

describe('changed', () => {
  it('keeps only what is different', () =>
    expect(
      changed(
        { pushes: { morning: '08:00', evening: '22:15' }, maxTone: 'gentle' },
        { pushes: { morning: '08:00', evening: '22:30' }, maxTone: 'gentle' },
      ),
    ).toEqual({ pushes: { evening: '22:30' } }));
});
