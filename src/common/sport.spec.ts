import { isSameSport } from './sport';

describe('isSameSport', () => {
  it.each([
    ['running', 'Running', true],
    ['walking', 'Fresh air', true],
    ['cycling', 'Fietsen', true],
    ['football', 'Voetbal', true],
    ['running', 'cycling', false],
    ['Stop watch', 'football', false],
  ])('%s and %s: %s', (a, b, same) => expect(isSameSport(a, b)).toBe(same));
});
