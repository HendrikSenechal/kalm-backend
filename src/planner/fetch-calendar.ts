import { lookup } from 'node:dns';
import { get, type RequestOptions } from 'node:https';
import { BlockList, isIP } from 'node:net';

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_REDIRECTS = 3;

// This computer and its network: a link may not lead the server there
// Apart, as a list with both holds an IPv4 address against the IPv6 ranges
const PRIVATE = { ipv4: new BlockList(), ipv6: new BlockList() };
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const) {
  PRIVATE.ipv4.addSubnet(net, bits, 'ipv4');
}
// Outside what's handed out on the internet, and what holds an IPv4 address
for (const [net, bits] of [
  ['::', 3],
  ['4000::', 2],
  ['8000::', 1],
  ['2002::', 16],
] as const) {
  PRIVATE.ipv6.addSubnet(net, bits, 'ipv6');
}

export const isPrivate = (address: string) => {
  const family = isIP(address) === 6 ? 'ipv6' : 'ipv4';
  return PRIVATE[family].check(address, family);
};

// Checked on the address that's really connected to
const publicLookup: RequestOptions['lookup'] = (host, options, done) =>
  lookup(host, { ...options, all: true }, (error, found) => {
    if (error) return done(error, '', 4);
    const [first] = found;
    if (!first || found.some(({ address }) => isPrivate(address))) {
      return done(new Error('Not a public address'), '', 4);
    }
    if (options.all) return done(null, found);
    done(null, first.address, first.family);
  });

/** The text at an https link on the internet. */
export function fetchCalendar(
  link: string,
  redirects = MAX_REDIRECTS,
): Promise<string> {
  const url = new URL(link);
  // An address instead of a name isn't looked up, so it wouldn't be checked
  if (url.protocol !== 'https:' || isIP(url.hostname.replace(/^\[|]$/g, ''))) {
    return Promise.reject(new Error('Not a public https link'));
  }
  return new Promise((resolve, reject) => {
    const request = get(
      url,
      {
        lookup: publicLookup,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { accept: 'text/calendar, */*', 'user-agent': 'calendar' },
      },
      (response) => {
        const { statusCode = 0, headers } = response;
        if (statusCode >= 300 && statusCode < 400 && headers.location) {
          response.resume();
          if (!redirects) return reject(new Error('Too many redirects'));
          try {
            const next = new URL(headers.location, url).href;
            fetchCalendar(next, redirects - 1).then(resolve, reject);
          } catch {
            reject(new Error('Not a link'));
          }
          return;
        }
        if (statusCode !== 200) {
          response.resume();
          return reject(new Error(`Status ${statusCode}`));
        }
        const parts: Buffer[] = [];
        let size = 0;
        response.on('data', (part: Buffer) => {
          size += part.length;
          if (size > MAX_BYTES) request.destroy(new Error('Too large'));
          else parts.push(part);
        });
        response.on('error', reject);
        response.on('end', () => resolve(Buffer.concat(parts).toString()));
      },
    );
    request.on('error', reject);
  });
}
