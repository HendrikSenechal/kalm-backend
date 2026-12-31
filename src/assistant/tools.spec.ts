import { groupsFor, openTools } from './tools';

describe('openTools', () => {
  it('keeps the rest for when it is needed', () => {
    const few = openTools(new Set());
    expect(few).toEqual(expect.arrayContaining(['look', 'undo', 'more_tools']));
    expect(few).not.toContain('save_settings');
    expect(openTools(new Set(['settings']))).toContain('save_settings');
  });
});

describe('groupsFor', () => {
  it.each([
    ['I feel anxious', []],
    ['I drank a glass of water', []],
    ['Plan my week', ['planning']],
    ['Add a habit: read ten pages', ['manage']],
    ['Zet mijn meldingen uit', ['settings']],
    ['Read every day before bed', ['manage', 'settings']],
  ])('opens for "%s" %j', (text, groups) => {
    expect(groupsFor(text)).toEqual(groups);
  });
});
