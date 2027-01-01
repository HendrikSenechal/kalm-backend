import {
  factsOf,
  findByHand,
  sportFrom,
  tokenFrom,
  nightOf,
} from './garmin.rules';

describe('sportFrom', () => {
  it.each([
    ['running', 'running'],
    ['trail_running', 'running'],
    ['virtual_ride', 'cycling'],
    ['indoor_cycling', 'cycling'],
    ['mountain_biking', 'cycling'],
    ['hiking', 'walking'],
    ['soccer', 'football'],
    ['strength_training', 'Strength training'],
    ['motorcycling', 'Motorcycling'],
    [undefined, 'Workout'],
  ])('%s is %s', (key, sport) => expect(sportFrom(key)).toBe(sport));
});

describe('factsOf', () => {
  it('takes what the app shows', () =>
    expect(
      factsOf({
        activityId: 1,
        activityType: { typeKey: 'running' },
        startTimeLocal: '2026-08-31 17:01:18',
        duration: 2400.9,
        distance: 8012.4,
        elevationGain: 41.6,
        averageHR: 151.4,
      }),
    ).toEqual({
      type: 'running',
      day: '2026-08-31',
      time: '17:01',
      minutes: 40,
      distanceKm: 8.01,
      heartRate: 151,
      elevation: 42,
    }));

  it('can do without the rest', () =>
    expect(
      factsOf({
        activityId: 1,
        startTimeLocal: '2026-08-31 17:01:18',
        duration: 1800,
      }),
    ).toMatchObject({ minutes: 30, distanceKm: null, heartRate: null }));
});

describe('findByHand', () => {
  const rows = [
    { id: 1, type: 'running', day: '2026-08-31', time: '17:30' },
    { id: 2, type: 'cycling', day: '2026-08-31', time: '17:00' },
  ];
  const run = { type: 'running', day: '2026-08-31', time: '17:01' };

  it('knows the same workout', () => expect(findByHand(rows, run)?.id).toBe(1));

  it('takes a stopwatch for any sport', () =>
    expect(findByHand(rows, { ...run, type: 'Stop watch' })?.id).toBe(1));

  it('keeps another one apart', () => {
    expect(findByHand(rows, { ...run, time: '09:00' })).toBeUndefined();
    expect(findByHand(rows, { ...run, day: '2026-09-01' })).toBeUndefined();
  });
});

describe('tokenFrom', () => {
  it.each([
    ['{"access_token":"abc.def-123"}', 'abc.def-123'],
    ['{"accessToken":"abc.def-123"}', 'abc.def-123'],
    ['"abc.def-123"', 'abc.def-123'],
    ['abc.def-123\n', 'abc.def-123'],
    ['eyJh.eyJz.c2ln-_x', 'eyJh.eyJz.c2ln-_x'],
    ['{"error":"no"}', null],
    ['<html>Sign in</html>', null],
  ])('%s', (body, token) => expect(tokenFrom(body)).toBe(token));
});

describe('nightOf', () => {
  const night = {
    calendarDate: '2026-12-31',
    sleepStartTimestampLocal: Date.UTC(2026, 11, 31, 1, 6),
    sleepEndTimestampLocal: Date.UTC(2026, 11, 31, 8, 58),
    sleepTimeSeconds: 27000,
    sleepWindowConfirmed: true,
    sleepScores: { overall: { value: 82 } },
  };

  it('reads the times as local', () =>
    expect(nightOf(night)).toEqual({
      day: '2026-12-31',
      bedtime: '01:06',
      wakeTime: '08:58',
      score: 82,
    }));

  it('can do without a score', () =>
    expect(nightOf({ ...night, sleepScores: null })?.score).toBeNull());

  it.each([
    ['not worn', { sleepTimeSeconds: null }],
    ['without a day', { calendarDate: null }],
    ['not finished', { sleepWindowConfirmed: false }],
  ])('leaves one %s', (_, change) =>
    expect(nightOf({ ...night, ...change })).toBeNull(),
  );
});
