const USUAL = 45;
const FOOTBALL = 120;
const FOOTBALL_NAMES = /voetbal|football|soccer/i;

// The same thing in other words, also in Dutch
const SAME = [
  FOOTBALL_NAMES,
  /fresh air|frisse lucht|\bwalk|wandel/i,
  /\brun(?!\w*\s+errands)|\bjog|\bhardlopen|\blopen/i,
  /cycl|\bbike|\bbiking|fiets/i,
  /\bswim|zwem/i,
];

export const isSameSport = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase() ||
  SAME.some((names) => names.test(a) && names.test(b));

/** How long a sport takes: as in the settings, else what's usual. */
export const sportMinutes = (
  name: string,
  own: { name: string; minutes: number }[] = [],
): number =>
  own.find((sport) => isSameSport(name, sport.name))?.minutes ??
  (FOOTBALL_NAMES.test(name) ? FOOTBALL : USUAL);
