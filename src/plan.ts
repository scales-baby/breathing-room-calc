// Which bills are due before the next payday?
//
// The days are counted on the calendar from today, straight through the end of
// the month, so a bill on 1 January is found on 24 December. The result goes
// into calculateBreathingRoom or canIAfford as it is. There is no second rule here.

import { nextMonthly, nextPayday, toDate, toDay, type PaySchedule } from "./calendar.js";
import { DEFAULT_DAILY_FLOOR_CENTS, readBill, whole, type Bill, type BillInput } from "./engine.js";

/** A bill with one due date, or one that comes back every month. With neither, it is due before payday. */
export type PlannedBill =
  | BillInput
  | {
      name?: string;
      amountCents: number;
      /** Due every month on this day, from 1 to 31. A shorter month uses its last day. */
      dueDay: number;
    };

/** When you are paid: a schedule, or the days left if you already know them. */
export type PaydayInput = PaySchedule | { daysUntilPayday: number };

export type PlanInput = PaydayInput & {
  /** The date to count from, such as "2026-12-24". */
  today: string;
  /** Money you have today. Leave out pay that has not landed. */
  cashCents: number;
  bills: readonly PlannedBill[];
  dailyFloorCents?: number;
};

export type Plan = {
  today: string;
  nextPayday: string;
  daysUntilPayday: number;
  paydayToday: boolean;
  cashCents: number;
  dailyFloorCents: number;
  /** Bills due before payday, soonest first. A bill with no date comes before the dated ones. */
  bills: Bill[];
  /** Bills first due on payday or after it. They are not counted, so they are listed here. */
  laterBills: Bill[];
};

/** Finds the next payday and every bill due before it. */
export function planUntilPayday(input: PlanInput): Plan {
  if (typeof input !== "object" || input === null) throw new TypeError("The input must be an object.");
  const given = input as Partial<PaySchedule & { daysUntilPayday: number }>;
  const today = toDay(input.today, "today");
  if (!Array.isArray(input.bills)) throw new TypeError("bills must be a list.");

  let days: number;
  let paydayToday: boolean;
  if (given.cadence === undefined && given.anchor === undefined) {
    if (given.daysUntilPayday === undefined) throw new TypeError("Add cadence and anchor, or daysUntilPayday.");
    days = whole(given.daysUntilPayday, "daysUntilPayday");
    paydayToday = days === 0;
  } else {
    if (given.daysUntilPayday !== undefined) throw new TypeError("Use cadence and anchor, or daysUntilPayday, not both.");
    if (given.cadence === undefined) throw new TypeError("anchor needs a cadence: weekly, fortnightly or monthly.");
    if (given.anchor === undefined) throw new TypeError("cadence needs an anchor: the date of any payday you know.");
    ({ daysUntilPayday: days, paydayToday } = nextPayday({ cadence: given.cadence, anchor: given.anchor }, input.today));
  }
  // The first day not to count. If payday is today, today still counts as one day.
  const end = today + (days || 1);
  const payday = toDate(today + days);

  const undated: Bill[] = [];
  const dated: { day: number; bill: Bill }[] = [];
  const later: { day: number; bill: Bill }[] = [];
  for (const [index, item] of (input.bills as unknown[]).entries()) {
    const bill = readBill(item, index);
    const dueDay = typeof item === "object" && item !== null ? (item as { dueDay?: unknown }).dueDay : undefined;
    if (dueDay === undefined) {
      if (bill.dueDate === undefined) undated.push(bill);
      else {
        // A date that has passed still counts. If you listed it, you still owe it.
        const day = toDay(bill.dueDate, `bills[${index}].dueDate`);
        (day < end ? dated : later).push({ day, bill });
      }
      continue;
    }
    if (bill.dueDate !== undefined) throw new TypeError(`bills[${index}] has both dueDate and dueDay. Use one.`);
    if (typeof dueDay !== "number" || !Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      throw new RangeError(`bills[${index}].dueDay must be a day of the month, from 1 to 31.`);
    }
    // A long wait can hold the same bill twice, such as 1 January and 1 February.
    let day = nextMonthly(dueDay, today);
    if (day >= end) later.push({ day, bill: { ...bill, dueDate: toDate(day) } });
    for (; day < end; day = nextMonthly(dueDay, day + 1)) dated.push({ day, bill: { ...bill, dueDate: toDate(day) } });
  }
  const soonestFirst = (list: { day: number; bill: Bill }[]) => list.sort((a, b) => a.day - b.day).map(({ bill }) => bill);

  return {
    today: input.today,
    nextPayday: payday,
    daysUntilPayday: days,
    paydayToday,
    cashCents: input.cashCents,
    dailyFloorCents: input.dailyFloorCents ?? DEFAULT_DAILY_FLOOR_CENTS,
    bills: [...undated, ...soonestFirst(dated)],
    laterBills: soonestFirst(later),
  };
}
