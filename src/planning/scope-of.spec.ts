import { type Block } from './draft-days';
import { scopeOf, startLater } from './plan-days';
import { type Shifted } from './shift-routines';

// A Wednesday
const TODAY = '2027-03-10';
const THURSDAY = '2027-03-11';
const FRIDAY = '2027-03-12';

it('does every day over when nothing sets one apart', () => {
  const scope = scopeOf({ days: [] }, 'Plan my days', TODAY);
  expect([THURSDAY, FRIDAY].every(scope.isOver)).toBe(true);
});

it('keeps the days nothing is said about', () => {
  const days = [{ day: THURSDAY, fullness: 'light' as const }];
  const scope = scopeOf({ days }, 'Make it lighter', TODAY);
  expect(scope.isOver(THURSDAY)).toBe(true);
  expect(scope.isKept(FRIDAY)).toBe(true);
  // Except when they ask for the whole week
  expect(scopeOf({ days }, 'Plan my week', TODAY).isKept(FRIDAY)).toBe(false);
});

it('keeps the days they did not name', () => {
  const scope = scopeOf({ days: [] }, 'Plan friday', TODAY);
  expect(scope.isOther(THURSDAY)).toBe(true);
  expect(scope.isOver(FRIDAY)).toBe(true);
});

it('adds to a day without doing it over', () => {
  const days = [{ day: FRIDAY, fullness: 'only_added' as const }];
  const scope = scopeOf({ days }, 'Add a party on friday', TODAY);
  expect(scope.isOnlyAdded(FRIDAY)).toBe(true);
  expect(scope.isOver(FRIDAY)).toBe(false);
});

it('starts a morning later after a night that got late', () => {
  const block = (startTime: string, endTime: string) =>
    ({ id: startTime, day: FRIDAY, startTime, endTime }) as Block;
  const night = (from: string | null) =>
    [{ day: FRIDAY, wake: '08:00', from }] as Shifted[];
  const blocks = [block('09:00', '10:30'), block('14:00', '15:00')];
  const moved = startLater(blocks, night(null), night('10:00'));
  expect(moved.map(({ startTime, endTime }) => [startTime, endTime])).toEqual([
    ['11:00', '12:30'],
    ['14:00', '15:00'],
  ]);
  expect(startLater(blocks, night(null), night(null))).toEqual(blocks);
});
