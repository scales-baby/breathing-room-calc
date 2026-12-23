// The words for a result. No blame, and Tight always comes with a next step.

import type { Affordability } from "./afford.js";
import type { Bill, BreathingRoom, BreathingRoomInput } from "./engine.js";
import { formatMoney, type Currency } from "./money.js";
import type { Plan } from "./plan.js";

const plain = (name: string) => name.replace(/\p{Cc}+/gu, " ");
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A label, then right-aligned amounts, then a note. */
function table(rows: string[][], amounts = 1): string {
  const width = (column: number) => Math.max(...rows.map((row) => row[column]?.length ?? 0));
  const line = (row: string[]) =>
    Array.from({ length: amounts + 2 }, (_, i) => {
      const cell = row[i] ?? "";
      return i === 0 ? cell.padEnd(width(i)) : i <= amounts ? cell.padStart(width(i)) : cell;
    });
  return rows.map((row) => `  ${line(row).join("  ")}`.trimEnd()).join("\n");
}

export type Known = Pick<BreathingRoomInput, "bills"> & Required<Pick<BreathingRoomInput, "cashCents" | "daysUntilPayday" | "dailyFloorCents">>;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-01-29" is Fri 29 Jan 2027, the same on every computer. */
function sayDate(date: string): string {
  const day = new Date(date);
  return `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]} ${date.slice(0, 4)}`;
}
const due = (bill: Bill) => (bill.dueDate === undefined ? "" : `due ${sayDate(bill.dueDate)}`);

/** Which payday this counts to, and which bills wait until after it. */
function sayPlan(plan: Plan | undefined): string[] {
  if (!plan) return [];
  const { nextPayday, daysUntilPayday: days, paydayToday, laterBills } = plan;
  const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
  return [
    [
      `Next payday: ${sayDate(nextPayday)}, ${when}.`,
      ...(paydayToday && days ? ["Today is a payday too. Count that pay in your cash once it lands."] : []),
      ...(laterBills.length ? [`Not counted, due on payday or later: ${laterBills.map((bill) => `${plain(bill.name)} (${sayDate(bill.dueDate!)})`).join(", ")}.`] : []),
    ].join("\n"),
  ];
}

const STATE = { roomy: "Roomy", snug: "Snug", tight: "Tight" } as const;

export function describe(
  input: Known,
  room: BreathingRoom,
  currency: Currency,
  plan?: Plan,
): string {
  const say = (cents: number) => formatMoney(cents, currency);
  const bills = [...room.coveredBills, ...room.uncoveredBills];
  const total = bills.reduce((sum, bill) => sum + bill.amountCents, 0);
  const sums = [
    ["Cash today", say(input.cashCents)],
    [`Bills (${bills.length})`, say(total ? -total : 0)],
  ];

  const note = (text: string, bill: Bill) => [text, due(bill)].filter(Boolean).join(", ");

  if (room.state === "tight") {
    const lines = [
      ...(input.cashCents < 0 ? [["Balance below zero", say(-input.cashCents), "to bring back to zero"]] : []),
      ...room.coveredBills.map((bill) => [plain(bill.name), say(bill.amountCents), note("covered", bill)]),
      ...room.uncoveredBills.map((bill) => [
        plain(bill.name),
        say(bill.amountCents),
        note(bill.fundedCents ? `${say(bill.fundedCents)} ready, ${say(bill.shortCents)} to find` : "to find", bill),
      ]),
    ];
    return [
      `Tight. ${say(room.shortfallCents)} to find before payday.`,
      table([...sums, ["To find", say(room.shortfallCents)]]),
      table(lines),
      bills.length
        ? "Ask whoever you owe what can move, before the first due date. Other plans can wait."
        : "Bring it back to zero first. Other plans can wait.",
      ...sayPlan(plan),
    ].join("\n\n");
  }

  const days = count(input.daysUntilPayday || 1, "day");
  const next =
    room.state === "roomy"
      ? "Nothing to fix. Go enjoy your evening."
      : room.freeToSpendCents === 0
        ? "Bills use exactly what you have. One that can move past payday would leave room for food and travel."
        : `That is under ${say(input.dailyFloorCents)} a day. A bill that can move past payday would help.`;
  return [
    `${room.state === "roomy" ? "Roomy" : "Snug"}. ${bills.length ? "Your bills are covered until payday." : "No bills are due before payday."}`,
    table([
      ...sums,
      ["Free to spend", say(room.freeToSpendCents)],
      ["Safe each day", say(room.dailySafeCents), `for ${days}`],
    ]),
    // With due dates, show which bills were counted.
    ...(bills.some((bill) => bill.dueDate) ? [table(bills.map((bill) => [plain(bill.name), say(bill.amountCents), due(bill)]))] : []),
    next,
    ...sayPlan(plan),
  ].join("\n\n");
}

export function describeAfford(input: Known, { priceCents, before, after }: Affordability, currency: Currency, plan?: Plan): string {
  const say = (cents: number) => formatMoney(cents, currency);
  const price = say(priceCents);
  const pair = (label: string, read: (room: BreathingRoom) => string, note = "") => [label, read(before), read(after), note];

  const answer =
    before.state === "tight"
      ? `Not before payday. You are already Tight, with ${say(before.shortfallCents)} to find before buying anything.`
      : after.state === "tight"
        ? `Not before payday. ${price} would take you from ${STATE[before.state]} to Tight, with ${say(after.shortfallCents)} to find.`
        : after.state === before.state
          ? `Yes. ${price} fits, and you stay ${STATE[after.state]}.`
          : `It fits, and ${price} takes you from ${STATE[before.state]} to ${STATE[after.state]}.`;
  const bills = after.coveredBills.length + after.uncoveredBills.length;
  const covered = bills ? "Your bills stay covered" : "No bills are due before payday";
  const next =
    after.state === "tight"
      ? `${bills ? "Bills go first." : "That would leave your balance below zero."} This can wait until payday.`
      : after.state === "roomy"
        ? `${covered}. Enjoy it, if you want it.`
        : after.freeToSpendCents === 0
          ? `${covered}. Nothing would be left for food and travel, so payday may be a kinder time.`
          : `${covered}. It leaves under ${say(input.dailyFloorCents)} a day, so payday may be a kinder time.`;

  return [
    answer,
    table(
      [
        ["", "Before", "After"],
        pair("Breathing Room", (room) => STATE[room.state]),
        pair("Free to spend", (room) => say(room.freeToSpendCents)),
        ...(after.state === "tight" ? [pair("To find", (room) => say(room.shortfallCents))] : []),
        pair("Safe each day", (room) => say(room.dailySafeCents), `for ${count(input.daysUntilPayday || 1, "day")}`),
      ],
      2,
    ),
    next,
    ...sayPlan(plan),
  ].join("\n\n");
}
