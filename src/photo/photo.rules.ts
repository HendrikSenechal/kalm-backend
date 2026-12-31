import { createHmac, timingSafeEqual } from 'node:crypto';

export const PHOTO_TYPES = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
} as const;
export type PhotoType = keyof typeof PHOTO_TYPES;

/** What a photo's own bytes say it is: a name or type can say anything. */
export function photoType(content: Buffer): PhotoType | null {
  if (content.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return 'jpg';
  }
  if (content.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) {
    return 'png';
  }
  return content.toString('latin1', 0, 4) === 'RIFF' &&
    content.toString('latin1', 8, 12) === 'WEBP'
    ? 'webp'
    : null;
}

const WEEK = 7 * 24 * 3600 * 1000;

const sign = (name: string, until: number, secret: string): string =>
  createHmac('sha256', secret)
    .update(`photo:${name}:${until}`)
    .digest('base64url');

/**
 * An address that only works for one to two weeks: an <img> can't sign in.
 * The same one all week, so the browser can keep the photo.
 */
export function photoPath(name: string, secret: string, now: number): string {
  const until = (Math.floor(now / WEEK) + 2) * WEEK;
  return `photos/${name}?until=${until}&key=${sign(name, until, secret)}`;
}

export function mayOpen(
  { name, until, key }: { name: string; until: string; key: string },
  secret: string,
  now: number,
): boolean {
  if (!(Number(until) > now)) return false;
  const right = Buffer.from(sign(name, Number(until), secret));
  const given = Buffer.from(String(key));
  return right.length === given.length && timingSafeEqual(right, given);
}
