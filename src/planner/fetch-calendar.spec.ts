import { fetchCalendar, isPrivate } from './fetch-calendar';

describe('fetchCalendar', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '::1',
    '::ffff:127.0.0.1',
    'fd00::1',
    'fe80::1',
  ])('knows %s is private', (address) => expect(isPrivate(address)).toBe(true));

  it.each(['142.250.74.110', '2a00:1450:400e::200e'])(
    'knows %s is public',
    (address) => expect(isPrivate(address)).toBe(false),
  );

  it.each([
    'http://example.com/a.ics',
    'https://127.0.0.1/a.ics',
    'https://[::1]/a.ics',
    'https://2130706433/a.ics',
    'https://localhost:3307/a.ics',
  ])("doesn't open %s", (link) =>
    expect(fetchCalendar(link)).rejects.toThrow(/public/),
  );
});
