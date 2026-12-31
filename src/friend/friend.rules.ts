// Who to see: friends on their own, and groups for those you only meet there.

interface Friend {
  id: number;
  name: string;
  group: string | null;
  withGroup: boolean;
  everyDays: number | null;
  daysAgo: number | null;
  overdue: number | null;
}

export interface ToSee {
  // A friend's id, or "group-" and its name
  id: string;
  // As in "Catch up with …"
  name: string;
  // Null: a friend on their own
  group: string | null;
  // Who you see
  friendIds: number[];
  // Having met one of these is having met them
  metBy: number[];
  everyDays: number | null;
  daysAgo: number | null;
  overdue: number | null;
}

// Its name says it's one already
const IS_GROUP =
  /\b(group|groep|gang|crew|club|team|friends|vrienden|family|familie)\b/i;

const groupName = (group: string): string =>
  IS_GROUP.test(group) ? group : `the ${group} group`;

/**
 * Everyone to ask about, longest past their time first. Who you only meet in
 * a group is in there once, as that whole group.
 */
export function toSee(friends: Friend[]): ToSee[] {
  const inGroup = friends.filter(({ group, withGroup }) => group && withGroup);
  const groups = [...new Set(inGroup.flatMap(({ group }) => group ?? []))].map(
    (group): ToSee => {
      const only = inGroup.filter((friend) => friend.group === group);
      const rhythms = only.flatMap(({ everyDays }) => everyDays ?? []);
      const everyDays = rhythms.length ? Math.min(...rhythms) : null;
      // Whoever was there last: one who missed it doesn't make it longer ago
      const [last] = only.toSorted(
        (a, b) => (a.daysAgo ?? Infinity) - (b.daysAgo ?? Infinity),
      );
      const since =
        last.daysAgo ??
        (last.overdue === null ? 0 : last.overdue + (last.everyDays ?? 0));
      return {
        id: `group-${group}`,
        name: groupName(group),
        group,
        friendIds: friends
          .filter((friend) => friend.group === group)
          .map(({ id }) => id),
        metBy: only.map(({ id }) => id),
        everyDays,
        daysAgo: last.daysAgo,
        overdue: everyDays === null ? null : since - everyDays,
      };
    },
  );
  const alone = friends
    .filter((friend) => !inGroup.includes(friend))
    .map(({ id, name, everyDays, daysAgo, overdue }): ToSee => ({
      id: String(id),
      name,
      group: null,
      friendIds: [id],
      metBy: [id],
      everyDays,
      daysAgo,
      overdue,
    }));
  return [...alone, ...groups].toSorted(
    (a, b) => (b.overdue ?? -Infinity) - (a.overdue ?? -Infinity) || 0,
  );
}

/** Its page: a group's is the list with only them. */
export const pathOf = ({ id, group }: ToSee): string =>
  group === null
    ? `/track/friends/${id}`
    : `/track/friends?group=${encodeURIComponent(group)}`;
