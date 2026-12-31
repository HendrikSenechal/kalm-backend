import { pathOf, toSee } from './friend.rules';

const friend = (id: number, more: object = {}) => ({
  id,
  name: `Friend ${id}`,
  group: null as string | null,
  withGroup: false,
  everyDays: 30 as number | null,
  daysAgo: 20 as number | null,
  overdue: -10 as number | null,
  ...more,
});
const inGroup = { group: 'Football', withGroup: true };

describe('toSee', () => {
  it('has who you only meet in the group once, as the whole group', () => {
    const rows = toSee([
      friend(1),
      friend(2, inGroup),
      friend(3, { ...inGroup, everyDays: 14, daysAgo: 40, overdue: 26 }),
      // Also seen on their own
      friend(4, { group: 'Football' }),
    ]);
    expect(rows.map(({ name }) => name).toSorted()).toEqual([
      'Friend 1',
      'Friend 4',
      'the Football group',
    ]);
    expect(rows[0]).toMatchObject({
      group: 'Football',
      friendIds: [2, 3, 4],
      metBy: [2, 3],
      // The last time and the shortest rhythm
      daysAgo: 20,
      everyDays: 14,
      overdue: 6,
    });
    expect(pathOf(rows[0])).toBe('/track/friends?group=Football');
  });

  it('counts from when they were added when never seen', () => {
    const [group] = toSee([
      friend(1, { ...inGroup, daysAgo: null, overdue: 5 }),
    ]);
    expect(group).toMatchObject({ daysAgo: null, overdue: 5 });
  });

  it('needs a group, and keeps a name that says it is one', () => {
    const rows = toSee([
      friend(1, { withGroup: true }),
      friend(2, { group: 'Vrienden Gent', withGroup: true }),
    ]);
    expect(rows.map(({ name }) => name)).toEqual(['Friend 1', 'Vrienden Gent']);
  });
});
