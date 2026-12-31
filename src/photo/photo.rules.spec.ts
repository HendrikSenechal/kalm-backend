import { mayOpen, photoPath, photoType } from './photo.rules';

const NOW = Date.UTC(2026, 11, 30);
const DAY = 24 * 3600 * 1000;
const parts = (path: string) => {
  const url = new URL(path, 'http://x/');
  return {
    name: url.pathname.split('/').at(-1)!,
    until: url.searchParams.get('until')!,
    key: url.searchParams.get('key')!,
  };
};

describe('the address of a photo', () => {
  const own = parts(photoPath('friend-1.jpg', 'secret', NOW));

  it('works for at least a week and stops after two', () => {
    expect(mayOpen(own, 'secret', NOW)).toBe(true);
    expect(mayOpen(own, 'secret', NOW + 7 * DAY)).toBe(true);
    expect(mayOpen(own, 'secret', NOW + 14 * DAY)).toBe(false);
  });

  it('works for that photo and that time only', () => {
    expect(mayOpen({ ...own, name: 'friend-2.jpg' }, 'secret', NOW)).toBe(
      false,
    );
    const later = String(Number(own.until) + DAY);
    expect(mayOpen({ ...own, until: later }, 'secret', NOW)).toBe(false);
    expect(mayOpen({ ...own, key: '' }, 'secret', NOW)).toBe(false);
    expect(mayOpen(own, 'another', NOW)).toBe(false);
  });
});

describe('photoType', () => {
  it('goes by what is in the file', () => {
    expect(photoType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
    expect(photoType(Buffer.from('RIFF0000WEBPVP8 '))).toBe('webp');
    expect(photoType(Buffer.from('<svg onload="x">'))).toBeNull();
    expect(photoType(Buffer.alloc(0))).toBeNull();
  });
});
