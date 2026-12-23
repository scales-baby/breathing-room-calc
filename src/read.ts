// Turns what a person typed into the numbers the engine needs.

import type { BillInput } from "./engine.js";
import { parseMoney } from "./money.js";

export function readDays(text: string): number {
  if (!/^\d{1,4}$/.test(text.trim())) throw new RangeError(`"${text}" is not a number of days. Use a whole number, such as 11.`);
  return Number(text);
}

/** "1450,60" or "Rent=1450,Phone=60". A blank is not zero, so no bills is written 0. */
export function readBills(text: string): BillInput[] {
  if (text.trim() === "0") return [];
  return text.split(",").map((item) => {
    if (!item.trim()) throw new RangeError("One of the bills is blank. Write them like 1450,60,48, or 0 if there are none.");
    const at = item.lastIndexOf("=");
    const amountCents = parseMoney(item.slice(at + 1));
    if (amountCents < 0) throw new RangeError(`"${item.trim()}" is below zero. Write bills as plain amounts.`);
    return at < 0 ? { amountCents } : { name: item.slice(0, at).trim(), amountCents };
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
