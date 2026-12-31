import { drizzle } from 'drizzle-orm/mysql2';
import * as mysql from 'mysql2/promise';
import { eq } from 'drizzle-orm';
import { DEFAULT_SETTINGS } from './default-settings';
import * as schema from './schema';
import { type MealKind } from '../common/enums';
import { addDays, today, weekday, weekStart } from '../common/dates';

// Fills the account of SEED_EMAIL with six weeks of made-up data, to see the
// app with something in it. Only while developing, and only into an account
// that has nothing yet.

// The same numbers every time, so screens can be compared
let state = 7;
const random = () => {
  state = (state * 16807) % 2147483647;
  return state / 2147483647;
};
const chance = (share: number) => random() < share;
const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];
const scale = (value: number) => Math.min(5, Math.max(1, Math.round(value)));

async function main() {
  const { SEED_EMAIL, DATABASE_URL, NODE_ENV } = process.env;
  if (NODE_ENV !== 'development') throw new Error('Only while developing');
  const connection = await mysql.createConnection({ uri: DATABASE_URL });
  try {
    const db = drizzle(connection, { schema, mode: 'default' });
    const [account] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, SEED_EMAIL!));
    if (!account) throw new Error('Run db:seed:dev first');
    const userId = account.id;
    const [existing] = await db
      .select({ id: schema.habit.id })
      .from(schema.habit)
      .where(eq(schema.habit.userId, userId))
      .limit(1);
    if (existing) {
      console.log('There is already data in this account: nothing changed');
      return;
    }

    const now = today();
    const start = addDays(weekStart(now), -35);
    const days = Array.from({ length: 42 }, (_, n) => addDays(start, n)).filter(
      (day) => day < now,
    );

    await db
      .update(schema.user)
      .set({
        settings: {
          ...DEFAULT_SETTINGS,
          targets: {
            kcal: 2400,
            protein: 130,
            carbs: 270,
            fat: 80,
            waterMl: 2000,
            sportMinutes: 30,
          },
          rhythm: {
            workday: { bed: '23:00', wake: '07:00' },
            weekend: { bed: '00:00', wake: '08:30' },
            windDown: 30,
            anchors: [
              { name: 'Lunch', time: '12:30' },
              { name: 'Dinner', time: '18:30' },
            ],
          },
          emergencyContacts: [
            { name: 'Example contact', phone: '0400 00 00 00' },
          ],
        },
      })
      .where(eq(schema.user.id, userId));

    const step = (id: string, name: string, minutes: number | null) => ({
      id,
      name,
      minutes,
    });
    const [morning, evening] = await db
      .insert(schema.routine)
      .values([
        {
          userId,
          name: 'Morning routine',
          timeOfDay: 'morning',
          startTime: '07:15',
          steps: [
            step('a', 'Glass of water', null),
            step('b', 'Stretch', 5),
            step('c', 'Shower', 10),
            step('d', 'Breakfast without phone', 15),
          ],
        },
        {
          userId,
          name: 'Evening routine',
          timeOfDay: 'evening',
          startTime: '22:15',
          steps: [
            step('a', 'Lay out clothes', 2),
            step('b', 'Brush teeth', 3),
            step('c', 'Read', 15),
          ],
        },
      ])
      .$returningId();

    const habit = (
      values: Partial<typeof schema.habit.$inferInsert> & {
        name: string;
        icon: string;
      },
    ): typeof schema.habit.$inferInsert => ({
      userId,
      timeOfDay: 'anytime',
      frequency: 'daily',
      weekdays: [],
      startDay: start,
      ...values,
    });
    const habits = await db
      .insert(schema.habit)
      .values([
        habit({
          name: 'Morning routine',
          icon: 'sunrise',
          timeOfDay: 'morning',
          routineId: morning.id,
        }),
        habit({ name: 'Meditate', icon: 'flower', timeOfDay: 'morning' }),
        habit({
          name: 'Drink water',
          icon: 'droplet',
          target: 8,
          unit: 'glasses',
        }),
        habit({
          name: 'Go for a run',
          icon: 'footprints',
          timeOfDay: 'afternoon',
          frequency: 'weekly',
          every: 2,
          sport: 'running',
        }),
        habit({ name: 'Journal', icon: 'pen', timeOfDay: 'evening' }),
        habit({
          name: 'Clean the kitchen',
          icon: 'home',
          timeOfDay: 'evening',
          frequency: 'weekdays',
          weekdays: [3, 6],
        }),
      ])
      .$returningId();

    const friends = await db
      .insert(schema.friend)
      .values([
        { userId, name: 'Friend One', group: 'Football', everyDays: 14 },
        {
          userId,
          name: 'Friend Two',
          group: 'School',
          everyDays: 30,
          birthday: `1998-${addDays(now, 5).slice(5)}`,
        },
        { userId, name: 'Friend Three', group: 'Football', everyDays: 21 },
        { userId, name: 'Friend Four', group: 'Work' },
      ])
      .$returningId();

    const meals: Record<MealKind, [string, number, number, number, number][]> =
      {
        breakfast: [
          ['Oatmeal with banana', 380, 12, 65, 8],
          ['2 slices of toast with peanut butter', 420, 16, 42, 21],
          ['Yoghurt with granola', 350, 15, 45, 12],
        ],
        lunch: [
          ['Sandwich with chicken and salad', 520, 34, 55, 16],
          ['Tomato soup with bread', 430, 13, 60, 14],
        ],
        dinner: [
          ['Spaghetti bolognese', 780, 38, 95, 24],
          ['Salmon with rice and broccoli', 690, 42, 66, 26],
          ['Vegetable curry with rice', 640, 17, 98, 19],
        ],
        snack: [
          ['Apple and a handful of nuts', 260, 6, 26, 16],
          ['Dark chocolate', 170, 2, 14, 12],
        ],
      };
    const at = {
      breakfast: '08:00',
      lunch: '12:30',
      dinner: '18:45',
      snack: '16:00',
    };

    for (const day of days) {
      const weekend = weekday(day) >= 6;
      const shortNight = chance(0.35);
      const active = chance(0.4);
      const social = chance(weekend ? 0.45 : 0.1);
      const mood =
        3.2 + (shortNight ? -1 : 0.4) + (active ? 0.6 : 0) + (social ? 0.5 : 0);
      const wiggle = () => (random() - 0.5) * 1.2;

      await db.insert(schema.sleep).values({
        userId,
        day,
        bedtime: shortNight
          ? pick(['00:40', '01:15', '00:55'])
          : pick(['22:50', '23:05', '23:20']),
        wakeTime: weekend
          ? pick(['08:20', '09:10'])
          : pick(['06:55', '07:05', '07:20']),
        score: Math.round((shortNight ? 58 : 80) + wiggle() * 8),
        rested: scale((shortNight ? 2 : 4) + wiggle()),
      });
      const checkins = (['morning', 'evening'] as const)
        .filter(() => chance(0.85))
        .map((moment) => ({
          userId,
          day,
          time: moment === 'morning' ? '08:05' : '21:35',
          moment,
          mood: scale(mood + wiggle()),
          energy: scale(mood + (shortNight ? -0.4 : 0.2) + wiggle()),
          tags:
            mood < 3
              ? [pick(['tired', 'anxious', 'restless'])]
              : [pick(['calm', 'content', 'focused'])],
          note: chance(0.15) ? 'A note about the day.' : null,
        }));
      if (checkins.length) await db.insert(schema.checkin).values(checkins);
      const kinds = (['breakfast', 'lunch', 'dinner', 'snack'] as const).filter(
        (kind) =>
          chance(
            { breakfast: 0.6, lunch: 0.9, dinner: 0.95, snack: 0.6 }[kind],
          ),
      );
      if (kinds.length) {
        await db.insert(schema.meal).values(
          kinds.map((kind) => {
            const [description, kcal, protein, carbs, fat] = pick(meals[kind]);
            return {
              userId,
              day,
              time: at[kind],
              kind,
              description,
              kcal,
              protein,
              carbs,
              fat,
              context: pick(['home', 'home', 'takeaway', 'out'] as const),
            };
          }),
        );
      }
      await db
        .insert(schema.water)
        .values({ userId, day, ml: 250 * (4 + Math.floor(random() * 6)) });
      if (active) {
        const type = pick([
          'running',
          'cycling',
          'football',
          'walking',
          'Padel',
        ]);
        await db.insert(schema.workout).values({
          userId,
          day,
          type,
          time: '18:00',
          minutes: 30 + Math.floor(random() * 50),
          distanceKm: ['running', 'cycling', 'walking'].includes(type)
            ? Math.round(
                (type === 'cycling' ? 25 : 6) * (0.7 + random() * 0.6) * 10,
              ) / 10
            : null,
          intensity: pick(['easy', 'moderate', 'hard'] as const),
          feelingBefore: scale(3 + wiggle()),
          feelingAfter: scale(4 + wiggle()),
          footballKind:
            type === 'football' ? pick(['training', 'match']) : null,
        });
      }
      if (social && day < addDays(now, -12)) {
        const [{ id }] = await db
          .insert(schema.hangout)
          .values({
            userId,
            day,
            kind: chance(0.8) ? 'in_person' : 'call',
            activity: pick(['Coffee', 'Dinner', 'Football', 'A walk']),
            feeling: scale(4 + wiggle()),
          })
          .$returningId();
        await db
          .insert(schema.hangoutFriend)
          .values({ hangoutId: id, friendId: pick(friends).id });
      }
      const logged = [
        { habitId: habits[1].id, count: chance(0.65) ? 1 : 0 },
        { habitId: habits[2].id, count: 4 + Math.floor(random() * 6) },
        // Skipped for a while now, to see what's said about it
        {
          habitId: habits[4].id,
          count: day < addDays(now, -4) && chance(0.7) ? 1 : 0,
        },
        {
          habitId: habits[5].id,
          count: [3, 6].includes(weekday(day)) && chance(0.8) ? 1 : 0,
        },
      ].filter(({ count }) => count);
      if (logged.length)
        await db
          .insert(schema.habitLog)
          .values(logged.map((log) => ({ ...log, userId, day })));
      for (const [routine, steps, share, time] of [
        [morning, ['a', 'b', 'c', 'd'], 0.7, '07:50'],
        [evening, ['a', 'b', 'c'], 0.5, '22:40'],
      ] as const) {
        const done = chance(share) ? [...steps] : steps.slice(0, 1);
        await db.insert(schema.routineLog).values({
          userId,
          routineId: routine.id,
          day,
          done,
          completedAt: done.length === steps.length ? time : null,
        });
      }
    }

    await db.insert(schema.plannerItem).values([
      { userId, title: 'Groceries', day: now, startTime: null },
      {
        userId,
        title: 'Work on the website',
        day: now,
        startTime: '09:30',
        endTime: '12:00',
      },
      {
        userId,
        title: 'Therapy',
        day: addDays(now, 1),
        startTime: '14:00',
        endTime: '15:00',
      },
      {
        userId,
        title: 'Football training',
        day: addDays(now, 2),
        startTime: '19:00',
        endTime: '20:30',
      },
    ]);
    const [finish, spanish] = await db
      .insert(schema.goal)
      .values([
        { userId, title: 'Finish my degree', term: 'long', areaId: 'work' },
        { userId, title: 'Speak Spanish', term: 'long', areaId: 'learning' },
      ])
      .$returningId();
    const [thesis] = await db
      .insert(schema.goal)
      .values([
        {
          userId,
          title: 'First draft of my thesis',
          term: 'medium',
          goalId: finish.id,
          day: addDays(now, 30),
        },
      ])
      .$returningId();
    await db.insert(schema.goal).values({
      userId,
      title: 'Outline of chapter one',
      term: 'short',
      goalId: thesis.id,
      day: addDays(now, 3),
    });
    await db.insert(schema.todo).values([
      { userId, title: 'Learn 20 words', goalId: spanish.id },
      { userId, title: 'Write the introduction', goalId: thesis.id },
      { userId, title: 'Mail my supervisor', goalId: thesis.id, day: now },
      { userId, title: 'Book a massage', areaId: 'care' },
      { userId, title: 'Bring back the library books', term: 'medium' },
      { userId, title: 'Go to the gym', day: now, time: '18:00' },
      {
        userId,
        title: 'Call the dentist',
        areaId: 'care',
        day: addDays(now, -1),
      },
    ]);
    const entries = await db
      .insert(schema.guideEntry)
      .values([
        {
          userId,
          type: 'exercise',
          title: 'Box breathing',
          source: 'therapist',
          body: 'Slows everything down when my body is tense.',
          tags: ['anxious', 'overwhelmed'],
          steps: [
            { text: 'Breathe in through your nose', seconds: 5 },
            { text: 'Hold it', seconds: 5 },
            { text: 'Breathe out slowly', seconds: 5 },
            { text: 'Hold it again', seconds: 5 },
          ],
        },
        {
          userId,
          type: 'method',
          title: 'Ten-minute walk without phone',
          source: 'me',
          body: 'Being outside gets me out of my head.',
          tags: ['restless', 'low energy', 'sad'],
          steps: [
            { text: 'Leave the phone at home', seconds: null },
            { text: 'Walk, and name five things you see', seconds: 600 },
          ],
        },
        {
          userId,
          type: 'method',
          title: 'Write it down',
          source: 'me',
          body: 'Everything on paper, no order needed. Then circle the one thing I can do.',
          tags: ['overwhelmed', "can't sleep"],
          steps: [],
        },
        {
          userId,
          type: 'insight',
          title: 'I sleep badly after scrolling in bed',
          source: 'me',
          body: 'The phone charges in the kitchen now.',
          tags: ["can't sleep"],
          steps: [],
        },
        {
          userId,
          type: 'trigger',
          title: 'Full inbox in the morning',
          source: 'therapist',
          body: 'It makes me freeze.',
          tags: ['overwhelmed', 'anxious'],
          steps: [
            { text: 'Close the inbox', seconds: null },
            { text: 'Pick one thing and do it for ten minutes', seconds: 600 },
          ],
        },
      ])
      .$returningId();
    await db.insert(schema.guideUse).values([
      {
        userId,
        entryId: entries[0].id,
        day: addDays(now, -9),
        helped: 4,
        feeling: 'anxious',
      },
      {
        userId,
        entryId: entries[0].id,
        day: addDays(now, -3),
        helped: 5,
        feeling: 'overwhelmed',
      },
      {
        userId,
        entryId: entries[1].id,
        day: addDays(now, -6),
        helped: 5,
        feeling: 'restless',
      },
      {
        userId,
        entryId: entries[2].id,
        day: addDays(now, -12),
        helped: 2,
        feeling: 'overwhelmed',
      },
    ]);
    await db.insert(schema.savedMeal).values([
      {
        userId,
        kind: 'breakfast',
        description: 'Oatmeal with banana',
        kcal: 380,
        protein: 12,
        carbs: 65,
        fat: 8,
      },
    ]);
    console.log('Demo data added');
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
