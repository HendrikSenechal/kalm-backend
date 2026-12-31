import { type CheckinMoment } from '../common/enums';

// Without a time: before or after the ones that have one
const UNKNOWN: Record<CheckinMoment, string> = {
  morning: '00:00',
  other: '12:00',
  evening: '24:00',
};

/** By day and time; at the same time, the first written first. */
export const inOrder = <
  T extends { day: string; time: string | null; moment: CheckinMoment },
>(
  rows: T[],
): T[] => {
  const at = ({ day, time, moment }: T) => `${day} ${time ?? UNKNOWN[moment]}`;
  return rows.toSorted((a, b) => at(a).localeCompare(at(b)));
};
