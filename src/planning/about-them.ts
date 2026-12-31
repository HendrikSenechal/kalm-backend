import { formatDay } from '../common/dates';
import { type AboutMe } from '../drizzle/schema.types';

/** What they told about themselves in the settings, for an AI to know. */
export function aboutThem(
  {
    birthday,
    gender,
    heightCm,
    weightKg,
    town,
    work,
    food,
    description,
  }: AboutMe,
  day: string,
): Record<string, string | number> {
  const age = birthday
    ? Number(day.slice(0, 4)) -
      Number(birthday.slice(0, 4)) -
      (day.slice(5) < birthday.slice(5) ? 1 : 0)
    : null;
  const known = {
    age: age !== null && age >= 0 ? age : null,
    // Without the weekday it was
    birthday: birthday && formatDay(birthday).replace(/^\w+ /, ''),
    gender,
    heightCm,
    weightKg,
    // Never the street or postcode
    livesIn: town,
    workOrStudy: work,
    eating: food,
    inTheirOwnWords: description,
  };
  return Object.fromEntries(
    Object.entries(known).flatMap(([name, value]) =>
      value === null || value === '' ? [] : [[name, value]],
    ),
  );
}
