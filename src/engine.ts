// Am I okay until payday?
//
//   Tight   cash does not cover the bills due before payday
//   Snug    bills are covered, and what is left is under the daily floor
//   Roomy   bills are covered, with the daily floor or more for every day
//
// Tight is checked first, so a real shortfall is never called Snug or Roomy.
// All money is whole cents. A daily amount is rounded down, so it never promises
// more than there is.

export type State = "roomy" | "snug" | "tight";

/**
 * A bill in cents, with a name if you have one. A due date is only carried through
 * to the result: every bill given to calculateBreathingRoom counts. To pick the
 * bills due before payday, use planUntilPayday first.
 */
export type BillInput = number | { name?: string; amountCents: number; dueDate?: string };

export type BreathingRoomInput = {
  /** Money you have today. Below zero for an overdrawn account. */
  cashCents: number;
  /** Bills due before payday, soonest first. Cash goes to them in this order. */
  bills: readonly BillInput[];
  /** Whole days to make the money last. 0 means payday is today, and today still counts as one day. */
  daysUntilPayday: number;
  /** What an ordinary day needs. Less than this each day is Snug. Default 2000. */
  dailyFloorCents?: number;
};

export type Bill = { name: string; amountCents: number; dueDate?: string };

/** `fundedCents` + `shortCents` is always `amountCents`. */
export type UncoveredBill = Bill & { fundedCents: number; shortCents: number };

export type BreathingRoom = {
  state: State;
  /** Cash left after every bill. Never below zero. */
  freeToSpendCents: number;
  /** The same for one day, rounded down to the cent. */
  dailySafeCents: number;
  /** What is missing for the bills, plus any overdraft. Zero unless Tight. */
  shortfallCents: number;
  coveredBills: Bill[];
  /** The first is where cash ran out. It may be partly funded. */
  uncoveredBills: UncoveredBill[];
};

/** 20.00 a day, in whichever currency you use. */
export const DEFAULT_DAILY_FLOOR_CENTS = 2_000;

export function whole(value: unknown, name: string, min = 0): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) {
    throw new TypeError(`${name} must be a whole number.`);
  }
  if (value < min) throw new RangeError(`${name} cannot be below zero.`);
  return value === 0 ? 0 : value; // -0 becomes 0
}

export function readBill(bill: unknown, index: number): Bill {
  const at = `bills[${index}]`;
  const fallback = `Bill ${index + 1}`;
  if (typeof bill !== "object" || bill === null) return { name: fallback, amountCents: whole(bill, at) };
  const { name, amountCents, dueDate } = bill as { name?: unknown; amountCents?: unknown; dueDate?: unknown };
  if (name !== undefined && typeof name !== "string") throw new TypeError(`${at}.name must be text.`);
  if (dueDate !== undefined && typeof dueDate !== "string") throw new TypeError(`${at}.dueDate must be text, written like 2027-01-29.`);
  return { name: name?.trim() || fallback, amountCents: whole(amountCents, `${at}.amountCents`), ...(dueDate !== undefined && { dueDate }) };
}

export function calculateBreathingRoom(input: BreathingRoomInput): BreathingRoom {
  if (typeof input !== "object" || input === null) throw new TypeError("The input must be an object.");
  const cash = whole(input.cashCents, "cashCents", -Infinity);
  const days = whole(input.daysUntilPayday, "daysUntilPayday") || 1;
  const floor = whole(input.dailyFloorCents ?? DEFAULT_DAILY_FLOOR_CENTS, "dailyFloorCents");
  if (!Array.isArray(input.bills)) throw new TypeError("bills must be a list.");
  const bills = Array.from(input.bills as unknown[], readBill);

  const due = bills.reduce((sum, bill) => sum + bill.amountCents, 0);
  const afterBills = cash - due;
  // Past this size a number can no longer hold every cent.
  if (!Number.isSafeInteger(due) || !Number.isSafeInteger(afterBills)) {
    throw new RangeError("These amounts are too large to add up exactly.");
  }

  // Cash goes to the soonest bill first. Once one falls short, nothing is left
  // for the bills after it.
  const coveredBills: Bill[] = [];
  const uncoveredBills: UncoveredBill[] = [];
  let left = Math.max(0, cash);
  for (const bill of bills) {
    const fundedCents = Math.min(left, bill.amountCents);
    left -= fundedCents;
    const shortCents = bill.amountCents - fundedCents;
    if (shortCents === 0) coveredBills.push(bill);
    else uncoveredBills.push({ ...bill, fundedCents, shortCents });
  }

  const freeToSpendCents = Math.max(0, afterBills);
  const dailySafeCents = Math.floor(freeToSpendCents / days);
  const state = afterBills < 0 ? "tight" : freeToSpendCents === 0 || dailySafeCents < floor ? "snug" : "roomy";

  return {
    state,
    freeToSpendCents,
    dailySafeCents,
    shortfallCents: Math.max(0, -afterBills),
    coveredBills,
    uncoveredBills,
  };
}
