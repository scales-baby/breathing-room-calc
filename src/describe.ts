// The words for a result. No blame, and Tight always comes with a next step.

import type { BreathingRoom, BreathingRoomInput } from "./engine.js";
import { formatMoney, type Currency } from "./money.js";

const plain = (name: string) => name.replace(/\p{Cc}+/gu, " ");
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function table(rows: string[][]): string {
  const width = (column: number) => Math.max(...rows.map((row) => row[column]?.length ?? 0));
  const [label, amount] = [width(0), width(1)];
  return rows
    .map(([a = "", b = "", note = ""]) => `  ${a.padEnd(label)}  ${b.padStart(amount)}  ${note}`.trimEnd())
    .join("\n");
}

export function describe(
  input: Required<Pick<BreathingRoomInput, "cashCents" | "daysUntilPayday" | "dailyFloorCents">>,
  room: BreathingRoom,
  currency: Currency,
): string {
  const say = (cents: number) => formatMoney(cents, currency);
  const bills = [...room.coveredBills, ...room.uncoveredBills];
  const due = bills.reduce((sum, bill) => sum + bill.amountCents, 0);
  const sums = [
    ["Cash today", say(input.cashCents)],
    [`Bills (${bills.length})`, say(due ? -due : 0)],
  ];

  if (room.state === "tight") {
    const lines = [
      ...(input.cashCents < 0 ? [["Balance below zero", say(-input.cashCents), "to bring back to zero"]] : []),
      ...room.coveredBills.map((bill) => [plain(bill.name), say(bill.amountCents), "covered"]),
      ...room.uncoveredBills.map((bill) => [
        plain(bill.name),
        say(bill.amountCents),
        bill.fundedCents ? `${say(bill.fundedCents)} ready, ${say(bill.shortCents)} to find` : "to find",
      ]),
    ];
    return [
      `Tight. ${say(room.shortfallCents)} to find before payday.`,
      table([...sums, ["To find", say(room.shortfallCents)]]),
      table(lines),
      bills.length
        ? "Ask whoever you owe what can move, before the first due date. Other plans can wait."
        : "Bring it back to zero first. Other plans can wait.",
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
    next,
  ].join("\n\n");
}
