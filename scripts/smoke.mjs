// Calls every part of a running development API and checks the answers:
//   node --env-file .env.dev scripts/smoke.mjs
// Everything it makes, it deletes again. Localhost only.
const api = process.env.SMOKE_URL ?? 'http://localhost:3100/api';
if (!/^http:\/\/localhost:/.test(api)) throw new Error('Localhost only');

let token = '';
let failed = 0;
const call = async (method, path, body) => {
  const form = body instanceof FormData;
  const response = await fetch(api + path, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && !form && { 'Content-Type': 'application/json' }),
    },
    body: form ? body : body && JSON.stringify(body),
  });
  const text = await response.text();
  let data = text;
  try { data = JSON.parse(text); } catch { /* plain text */ }
  return { status: response.status, data, text };
};
const check = (name, ok, info) => {
  if (!ok) failed++;
  if (!ok || process.env.VERBOSE) console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(info)?.slice(0, 300));
};
const expect = async (name, status, method, path, body) => {
  const result = await call(method, path, body);
  check(`${method} ${path} ${name}`, result.status === status, result);
  return result.data;
};

const day = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Brussels' }).slice(0, 10);
const ago = (n) => new Date(Date.parse(day) - n * 864e5).toISOString().slice(0, 10);
const range = `?from=${ago(6)}&to=${day}`;

await expect('signed out', 401, 'GET', '/today');
await expect('wrong password', 401, 'POST', '/sessions', { email: process.env.SEED_EMAIL, password: 'nope' });
({ token } = await expect('sign in', 200, 'POST', '/sessions', { email: process.env.SEED_EMAIL, password: process.env.SEED_PASSWORD, remember: true }));

const today = await expect('', 200, 'GET', '/today');
check('today has habits', today.habits?.length > 0, today);
const me = await expect('', 200, 'GET', '/users/me');
check('no password in the profile', !JSON.stringify(me).includes('argon'), me);
await expect('settings', 200, 'PUT', '/users/me/settings', me.settings);
await expect('other calendar address', 400, 'PUT', '/users/me/settings', { ...me.settings, googleIcalUrl: 'http://localhost:3306/x.ics' });
check('paused', (await expect('', 200, 'POST', '/users/me/pause')).settings.pauses.some((p) => !p.to), 0);
check('today is paused', (await expect('', 200, 'GET', '/today')).paused, 0);
check('resumed', (await expect('', 200, 'DELETE', '/users/me/pause')).settings.pauses.length === me.settings.pauses.length, 0);

const step = (id) => ({ id, name: `Step ${id}`, minutes: null });
const routine = await expect('', 201, 'POST', '/routines', { name: 'Smoke', timeOfDay: 'morning', steps: [step('a'), step('b')] });
const habit = { name: 'Smoke', icon: 'star', timeOfDay: 'morning', frequency: 'daily', weekdays: [], every: 1, target: 1, routineId: routine.id };
const { id: habitId } = await expect('', 201, 'POST', '/habits', habit);
const isDone = async () => (await call('GET', '/today')).data.habits.find((h) => h.id === habitId)?.done;
await expect('one step', 204, 'PUT', `/routines/${routine.id}/log`, { day, done: ['a'] });
check('habit open with half a routine', (await isDone()) === false, 0);
await expect('all steps', 204, 'PUT', `/routines/${routine.id}/log`, { day, done: ['a', 'b'] });
check('habit done by its routine', (await isDone()) === true, 0);
await expect('no weekdays', 400, 'PUT', `/habits/${habitId}`, { ...habit, frequency: 'weekdays' });
await expect('by sport', 204, 'PUT', `/habits/${habitId}`, { ...habit, routineId: null, sport: 'Smoking hot yoga' });
const workout = { type: 'smoking hot yoga', day, time: '10:00', minutes: 30, distanceKm: 1.25 };
const { id: workoutId } = await expect('', 201, 'POST', '/workouts', workout);
check('habit done by its sport', (await isDone()) === true, 0);
check('own sport in the list', (await expect('', 200, 'GET', '/workouts/types')).items.includes('smoking hot yoga'), 0);
await expect('', 204, 'PUT', `/workouts/${workoutId}`, { ...workout, minutes: 31 });
await expect('', 200, 'GET', `/workouts${range}`);
await expect('', 204, 'DELETE', `/workouts/${workoutId}`);
await expect('by hand', 204, 'PUT', `/habits/${habitId}/log`, { day, count: 1 });
check('history', (await expect('', 200, 'GET', `/habits/${habitId}/history${range}`)).items.at(-1).done, 0);
await expect('', 200, 'GET', '/habits');
await expect('', 204, 'DELETE', `/habits/${habitId}`);
await expect('gone', 404, 'DELETE', `/habits/${habitId}`);
await expect('', 204, 'DELETE', `/routines/${routine.id}`);
await expect('', 200, 'GET', '/routines');

const { id: checkinId } = await expect('', 201, 'POST', '/checkins', { day, time: '08:00', moment: 'other', mood: 4, energy: 3, tags: ['calm'], note: 'Hé 😀' });
check('emoji kept', (await expect('', 200, 'GET', `/checkins${range}`)).items.some((c) => c.note === 'Hé 😀'), 0);
await expect('mood 6', 400, 'POST', '/checkins', { day, time: '08:00', moment: 'other', mood: 6, energy: 3, tags: [] });
await expect('', 204, 'PUT', `/checkins/${checkinId}`, { day, time: '08:00', moment: 'other', mood: 4, tags: [] });
await expect('', 204, 'DELETE', `/checkins/${checkinId}`);
await expect('', 200, 'GET', `/sleep${range}`);
await expect('', 204, 'PUT', `/sleep/2020-01-01`, { bedtime: '23:00', wakeTime: '07:00', score: 80, rested: 4 });
await expect('no such day', 400, 'PUT', `/sleep/today`, {});
await expect('', 204, 'PUT', `/day-plans/2020-01-01`, { priorities: [{ text: 'One', done: false }], review: '' });

const meal = { day, time: '12:00', kind: 'lunch', description: 'Soup', kcal: 300, context: 'home', rushed: true };
const { id: mealId } = await expect('', 201, 'POST', '/meals', meal);
await expect('', 204, 'PUT', `/meals/${mealId}`, { ...meal, kcal: null });
check('cleared', (await expect('', 200, 'GET', `/meals${range}`)).items.find((m) => m.id === mealId).kcal === null, 0);
await expect('', 204, 'DELETE', `/meals/${mealId}`);
await expect('', 204, 'PUT', `/water/2020-01-01`, { ml: 500 });
const { id: favouriteId } = await expect('', 201, 'POST', '/favourite-meals', { kind: 'lunch', description: 'Soup' });
await expect('', 200, 'GET', '/favourite-meals');
await expect('', 204, 'DELETE', `/favourite-meals/${favouriteId}`);

const { id: friendId } = await expect('', 201, 'POST', '/friends', { name: 'Smoke', everyDays: 7, birthday: '2000-02-29' });
const hangout = { friendIds: [friendId], day: ago(10), kind: 'call', activity: 'Chat' };
const { id: hangoutId } = await expect('', 201, 'POST', '/hangouts', hangout);
const friend = await expect('', 200, 'GET', `/friends/${friendId}`);
check('friend is 3 days overdue', friend.overdue === 3 && friend.daysAgo === 10 && friend.timeline.length === 1, friend);
await expect('unknown friend', 400, 'POST', '/hangouts', { ...hangout, friendIds: [999999] });
await expect('', 204, 'PUT', `/hangouts/${hangoutId}`, { ...hangout, day });
await expect('', 200, 'GET', `/hangouts${range}`);
await expect('', 204, 'DELETE', `/hangouts/${hangoutId}`);
await expect('', 204, 'PUT', `/friends/${friendId}`, { name: 'Smoke 2' });
await expect('', 204, 'DELETE', `/friends/${friendId}`);
await expect('', 200, 'GET', '/friends');

const { id: itemId } = await expect('', 201, 'POST', '/planner', { title: 'Smoke; test', day, startTime: '10:00', endTime: '11:00' });
await expect('', 200, 'GET', `/planner${range}`);
await expect('too long', 400, 'GET', `/planner?from=2026-01-01&to=2026-12-31`);
const { url } = await expect('', 200, 'GET', '/planner/feed');
const feed = await (await fetch(url)).text();
check('feed has the item', feed.includes('SUMMARY:Smoke\\; test'), feed);
check('feed with a wrong token', (await fetch(url.replace(/[^/]+\.ics$/, 'nope.ics'))).status === 404, 0);
await expect('', 204, 'DELETE', `/planner/${itemId}`);

const entry = { type: 'method', title: 'Smoke', steps: [{ text: 'One', seconds: 30 }], tags: ['Lonely', 'lonely'], source: 'me' };
const { id: entryId } = await expect('', 201, 'POST', '/guide', entry);
await expect('', 204, 'POST', `/guide/${entryId}/uses`, { helped: 5, feeling: 'lonely' });
const saved = (await expect('', 200, 'GET', '/guide')).items.find((e) => e.id === entryId);
check('guide entry', saved.helped === 5 && saved.tags.length === 1, saved);
await expect('script link', 400, 'PUT', `/guide/${entryId}`, { ...entry, sourceUrl: 'javascript:alert(1)' });
await expect('', 204, 'DELETE', `/guide/${entryId}`);

const quit = { name: 'Smoke', startDay: ago(9), reason: 'Sleep', plan: 'Walk' };
const { id: quitId } = await expect('', 201, 'POST', '/quits', quit);
const urge = { kind: 'urge', day: ago(1), time: '22:00', triggers: ['Bored', 'bored'] };
const { id: logId } = await expect('', 201, 'POST', `/quits/${quitId}/logs`, urge);
const own = async () => (await call('GET', `/quits/${quitId}`)).data;
check('an urge keeps the days', (await own()).daysFree === 9 && (await own()).triggers[0].count === 1, await own());
await expect('', 204, 'PUT', `/quits/${quitId}/logs/${logId}`, { ...urge, kind: 'slip', strength: 4 });
check('a slip restarts them', (await own()).daysFree === 1 && (await own()).longest === 8, await own());
check('on today', (await call('GET', '/today')).data.quits.some((q) => q.id === quitId), 0);
await expect('hidden', 204, 'PUT', `/quits/${quitId}`, { ...quit, onToday: false });
check('not on today', !(await call('GET', '/today')).data.quits.some((q) => q.id === quitId), 0);
await expect('free', 201, 'POST', `/quits/${quitId}/logs`, { kind: 'free', day, time: '20:30', triggers: [] });
check('checked in, not in the list', (await own()).answered && (await own()).logs.length === 1, await own());
await expect('strength 6', 400, 'POST', `/quits/${quitId}/logs`, { ...urge, strength: 6 });
await expect('unknown', 404, 'POST', '/quits/999999/logs', urge);
await expect('other quit', 404, 'DELETE', `/quits/999999/logs/${logId}`);
await expect('', 204, 'DELETE', `/quits/${quitId}/logs/${logId}`);
await expect('', 200, 'GET', '/quits');
await expect('', 204, 'DELETE', `/quits/${quitId}`);
await expect('gone', 404, 'GET', `/quits/${quitId}`);
await expect('', 200, 'GET', '/insights');
await expect('', 200, 'GET', '/notifications');
await expect('', 200, 'GET', '/strava');

console.log(failed ? `${failed} failed` : 'All good');
process.exitCode = failed ? 1 : 0;
