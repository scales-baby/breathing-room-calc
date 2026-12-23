// Paydays as dates on a calendar.
//
// A date is text such as "2027-01-29", with no time and no time zone. It is
// counted in whole UTC days, and UTC has no clock changes, so a clock change
// where you live can never move a payday.

export const CADENCES = ["weekly", "fortnightly", "monthly"] as const;

/** Every 7 days, every 14 days, or the same day of every month. */
export type Cadence = (typeof CADENCES)[number];

export type PaySchedule = {
  /** "biweekly" is read as fortnightly: every 2 weeks, not twice a month. */
  cadence: Cadence | "biweekly";
  /** Any payday you know, such as your last one or your next one. No payday is counted before it. */
  anchor: string;
};

export type NextPayday = {
  /** The first payday after today. */
  date: string;
  /** Whole days from today to that payday. Never below 1. */
  daysUntilPayday: number;
  /** True when today is a payday too. The pay for it belongs in your cash once it lands. */
  paydayToday: boolean;
};

const DAY = 86_400_000;

/** Reads a cadence in any case. */
export function parseCadence(text: string): Cadence {
  const word = typeof text === "string" ? text.trim().toLowerCase() : "";
  const cadence = word === "biweekly" ? "fortnightly" : CADENCES.find((c) => c === word);
  if (!cadence) throw new RangeError(`"${text}" is not a supported cadence. Use weekly, fortnightly (every 2 weeks) or monthly.`);
  return cadence;
}

/** A date as a count of whole days. Refuses days that do not exist, such as 30 February. */
export function toDay(date: unknown, name: string): number {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const time = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8)));
    if (new Date(time).toISOString().slice(0, 10) === date) return time / DAY;
  }
  throw new RangeError(`${name} must be a real date, written like 2027-01-29.`);
}

export function toDate(day: number): string {
  const date = new Date(day * DAY);
  if (!(date.getUTCFullYear() <= 9999)) throw new RangeError("That is too far ahead to put a date on.");
  return date.toISOString().slice(0, 10);
}

/** Today where you are, whatever the time is in UTC. */
export function localDate(now = new Date()): string {
  return toDate(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY);
}

/**
 * The first time a day of the month comes round, on or after `from`. A month
 * without that day uses its last one, and the month after goes back to the
 * day you gave: 31 January, 28 February, 31 March.
 */
export function nextMonthly(dayOfMonth: number, from: number): number {
  const start = new Date(from * DAY);
  for (let month = start.getUTCMonth(); ; month++) {
    const lastOfMonth = Date.UTC(start.getUTCFullYear(), month + 1, 0) / DAY;
    const firstOfMonth = Date.UTC(start.getUTCFullYear(), month, 1) / DAY;
    const day = Math.min(firstOfMonth + dayOfMonth - 1, lastOfMonth);
    if (day >= from) return day;
  }
}

/** The first payday on or after a day. */
function paydayFrom({ cadence, anchor }: PaySchedule, from: number): number {
  const every = parseCadence(cadence);
  const first = toDay(anchor, "anchor");
  if (from <= first) return first;
  if (every === "monthly") return nextMonthly(Number(anchor.slice(8)), from);
  const step = every === "weekly" ? 7 : 14;
  return first + Math.ceil((from - first) / step) * step;
}

/**
 * The next payday after `today`. On a payday this is the one after it, so the
 * bills in between are never left out.
 */
export function nextPayday(schedule: PaySchedule, today: string): NextPayday {
  const now = toDay(today, "today");
  const next = paydayFrom(schedule, now + 1);
  return { date: toDate(next), daysUntilPayday: next - now, paydayToday: paydayFrom(schedule, now) === now };
}

/** Every payday from one date to another, both included. Some months have 3 fortnightly paydays, or 5 weekly ones. */
export function paydaysBetween(schedule: PaySchedule, from: string, to: string): string[] {
  const last = toDay(to, "to");
  const paydays: string[] = [];
  for (let day = paydayFrom(schedule, toDay(from, "from")); day <= last; day = paydayFrom(schedule, day + 1)) paydays.push(toDate(day));
  return paydays;
}
