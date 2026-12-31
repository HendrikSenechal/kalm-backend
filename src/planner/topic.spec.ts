import { aboutOf, friendsIn, isCall, isWork } from './topic';

const known = {
  habits: [
    { name: 'Meditate', icon: 'flower', sport: null },
    { name: 'Go for a run', icon: 'footprints', sport: 'running' },
  ],
  goals: [
    { name: 'Finishing my career orientation task', isWork: true },
    { name: 'Bachelors thesis', isWork: null },
    { name: 'Speak Spanish', isWork: false },
    { name: 'Run a half marathon', isWork: false },
  ],
  todos: [
    { name: 'Call the bank', isWork: null },
    { name: 'Mail my supervisor', isWork: true },
  ],
  friends: ['An', 'Bram'],
};
const topicOf = (title: string) => aboutOf({ title, topic: null }, known).topic;

describe('aboutOf', () => {
  it.each([
    ['Meditate', 'habit'],
    ['Go for a run', 'sport'],
    ['Football training', 'sport'],
    ['Walk outside', 'sport'],
    ['Career orientation task', 'goal'],
    ['Career orientation task: write part 1', 'goal'],
    ['Bachelorproef', 'goal'],
    ['Work on the website', 'goal'],
    ['Call the bank', 'todo'],
    ['Boodschappen', 'todo'],
    ['Call or text Bram', 'friends'],
    ['Koffie met An', 'friends'],
    ['Plan the trip', 'other'],
    ['Quiet moment', 'calm'],
    ['Read or listen to music', 'free'],
    ['Lunch with mum', 'meal'],
    ['Something', 'other'],
  ])('"%s" is %s', (title, topic) => expect(topicOf(title)).toBe(topic));

  it.each([
    ['Career orientation task: write part 1', 'work'],
    ['Bachelors thesis', 'work'],
    ['Mail my supervisor', 'work'],
    ['Meeting', 'work'],
    ['Speak Spanish: learn 20 words', 'personal'],
    ['Run a half marathon', 'sport'],
    ['Go for a run', 'sport'],
    ['Work out', 'sport'],
    ['Call the bank', 'personal'],
    ['Meditate', 'personal'],
    ['Koffie met An', 'friends'],
    ['Birthday party', 'friends'],
    ['Journal', 'journal'],
    ['Dagboek schrijven', 'journal'],
    ['Something', 'personal'],
  ])('"%s" has the colour of %s', (title, group) =>
    expect(aboutOf({ title, topic: null }, known).group).toBe(group),
  );

  it('gives a habit its icon', () =>
    expect(aboutOf({ title: 'meditate', topic: null }, known).icon).toBe(
      'flower',
    ));

  it('is green when short-term, unless its area or title says otherwise', () => {
    const short = (name: string, inWork: boolean | null = null) => {
      const goals = [{ name, isWork: inWork, isShort: true }];
      return aboutOf({ title: name, topic: null }, { ...known, goals });
    };
    expect(short('Factuur Janssens')).toMatchObject({
      group: 'work',
      isWork: false,
    });
    expect(short('Facturatie Studio Noord').group).toBe('work');
    expect(short('Tandarts', false).group).toBe('personal');
    expect(short('Dinner with Bram').group).toBe('friends');
    const todos = [{ name: 'Boodschappen', isWork: null, isShort: true }];
    expect(
      aboutOf({ title: 'Boodschappen', topic: null }, { ...known, todos }),
    ).toMatchObject({ topic: 'todo', group: 'work', isWork: false });
  });

  it('keeps to what you chose', () =>
    expect(
      aboutOf({ title: 'Football training', topic: 'friends' }, known),
    ).toMatchObject({ topic: 'friends', icon: null, group: 'friends' }));

  it('has the colour you chose, whatever the title says', () => {
    const groupOf = (title: string, topic: 'work' | 'personal' | 'goal') =>
      aboutOf({ title, topic }, known).group;
    expect(groupOf('Speak Spanish', 'work')).toBe('work');
    expect(groupOf('Meeting', 'personal')).toBe('personal');
    expect(groupOf('Journal', 'personal')).toBe('personal');
    // The assistant's, for anything it works on
    expect(groupOf('Speak Spanish', 'goal')).toBe('personal');
    expect(groupOf('Write the introduction', 'goal')).toBe('work');
  });
});

describe('isWork', () => {
  const areas = [
    { id: 'work', name: 'School and work' },
    { id: 'x', name: 'Mijn werk' },
    { id: 'care', name: 'Taking care of myself' },
  ];
  const goals = [
    { id: 1, goalId: null, areaId: 'x' },
    { id: 2, goalId: 1, areaId: null },
    { id: 3, goalId: 3, areaId: 'gone' },
  ];

  it('looks at the area, also that of the goal above it', () => {
    const of = (areaId: string | null, goalId: number | null = null) =>
      isWork({ areaId, goalId }, goals, areas);
    expect([of('work'), of('care'), of(null)]).toEqual([true, false, null]);
    expect([of(null, 2), of('care', 2), of(null, 3)]).toEqual([
      true,
      false,
      null,
    ]);
  });
});

describe('friendsIn', () => {
  const friends = [
    { id: 1, name: 'An' },
    { id: 2, name: 'Bram Peeters' },
    { id: 3, name: 'Tom Maes' },
    { id: 4, name: 'Tom Claes' },
  ];
  it.each([
    ['Get together with An', [1]],
    ['Voetbal Bram', [2]],
    ['Dinner with An and Bram', [1, 2]],
    ['Coffee with tom maes', [3]],
    // Which Tom?
    ['Coffee with Tom', []],
    ['Plan the trip', []],
    ['Buy a present for Bram', []],
    ['Get together', []],
  ])('%s', (title, ids) => {
    expect(friendsIn({ title, friendIds: null }, friends)).toEqual(ids);
  });

  it('goes by who was chosen, also when that is nobody', () => {
    const title = 'Drinks with An';
    expect(friendsIn({ title, friendIds: [3, 99] }, friends)).toEqual([3]);
    expect(friendsIn({ title, friendIds: [] }, friends)).toEqual([]);
  });

  it('tells a call from seeing them', () => {
    expect(isCall('Call or text Bram')).toBe(true);
    expect(isCall('Dinner with Bram')).toBe(false);
  });
});
