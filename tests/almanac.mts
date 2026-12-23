// A second calendar for the tests to check against. It walks one day at a time
// from a printed table of month lengths, and never uses Date or the code in src.
const LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const leap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
export const lengthOf = (year: number, month: number) => (month === 2 && leap(year) ? 29 : LENGTHS[month - 1]!);
export const written = (year: number, month: number, day: number) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

export type Day = { date: string; day: number; lastOfMonth: boolean };

/** Every day of some years, in order. */
export function almanac(from: number, to: number): Day[] {
  const days: Day[] = [];
  for (let year = from; year <= to; year++)
    for (let month = 1; month <= 12; month++)
      for (let day = 1; day <= lengthOf(year, month); day++) days.push({ date: written(year, month, day), day, lastOfMonth: day === lengthOf(year, month) });
  return days;
}

/** Whether a monthly date lands on this day. A short month uses its last day. */
export const lands = (dayOfMonth: number, { day, lastOfMonth }: Day) => day === dayOfMonth || (lastOfMonth && day < dayOfMonth);
