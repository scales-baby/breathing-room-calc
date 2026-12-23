// Turns what a person typed into the numbers the engine needs.

import { toDay } from "./calendar.js";
import { parseMoney } from "./money.js";
import type { PlannedBill } from "./plan.js";

export function readDays(text: string): number {
  if (!/^\d{1,4}$/.test(text.trim())) throw new RangeError(`"${text}" is not a number of days. Use a whole number, such as 11.`);
  return Number(text);
}

/** Reads what follows the @ in a bill: 1 for the 1st of every month, or one full date. */
function readDue(text: string): { dueDay: number } | { dueDate: string } {
  const due = text.trim();
  if (/^\d{1,2}$/.test(due) && Number(due) >= 1 && Number(due) <= 31) return { dueDay: Number(due) };
  toDay(due, `"${due}"`);
  return { dueDate: due };
}

/** "1450,60", "Rent=1450,Phone=60" or, with due dates, "Rent=1450@1,Phone=60@2027-01-05". A blank is not zero, so no bills is written 0. */
export function readBills(text: string): PlannedBill[] {
  if (text.trim() === "0") return [];
  return text.split(",").map((item) => {
    if (!item.trim()) throw new RangeError("One of the bills is blank. Write them like 1450,60,48, or 0 if there are none.");
    const at = item.lastIndexOf("=");
    const [amount = "", ...due] = item.slice(at + 1).split("@");
    if (due.length > 1) throw new RangeError(`"${item.trim()}" has more than one @. Write a due date like Rent=1450@1 or Rent=1450@2027-01-01.`);
    const amountCents = parseMoney(amount);
    if (amountCents < 0) throw new RangeError(`"${item.trim()}" is below zero. Write bills as plain amounts.`);
    return { ...(at >= 0 && { name: item.slice(0, at).trim() }), amountCents, ...(due[0] !== undefined && readDue(due[0])) };
  });
}

/** Asks one question. */
export type Ask = (question: string) => Promise<string>;

/** Asks until the answer can be read. */
export async function askFor<T>(ask: Ask, say: (line: string) => void, question: string, read: (text: string) => T): Promise<T> {
  for (;;) {
    const answer = await ask(question);
    try {
      return read(answer);
    } catch (error) {
      say((error as Error).message);
    }
  }
}
