#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { canIAfford } from "./afford.js";
import { localDate, parseCadence, toDay } from "./calendar.js";
import { describe, describeAfford, type Known } from "./describe.js";
import { calculateBreathingRoom, DEFAULT_DAILY_FLOOR_CENTS } from "./engine.js";
import { parseCurrency, parseMoney, type Currency } from "./money.js";
import { planUntilPayday, type Plan, type PlanInput, type PlannedBill } from "./plan.js";
import { askFor, readBills, readDays } from "./read.js";

const HELP = `breathing-room: am I okay until payday?

  breathing-room                     Asks for your numbers
  breathing-room --cash 2400 --bills 1450,60,48 --days 11
  breathing-room --cash 2400 --bills Rent=1450,Phone=60 --days 11 --json
  breathing-room --cash 2400 --bills 1450,60,48 --days 11 --can-i-afford 150
  breathing-room --cash 2400 --bills Rent=1450@1,Phone=60@15 --cadence fortnightly --anchor 2027-01-01

  --cash <amount>      Money you have today. Can be below zero
  --bills <list>       Bills due before payday, soonest first. 0 if there are none
                       Commas separate bills, so write 1450 and not 1,450
                       Add a due date and only bills due before payday count:
                       Rent=1450@1 (every month on the 1st) or Tax=300@2027-01-31
  --days <number>      Days until payday. 0 if it is today
  --cadence <how often>
                       In place of --days: weekly, fortnightly (every 2 weeks,
                       also called biweekly) or monthly. Needs --anchor
  --anchor <date>      Any payday you know, last or next, like 2027-01-01
  --today <date>       Count from this date and not from today
  --floor <amount>     What an ordinary day needs (20 by default)
  --currency <code>    USD, SGD, GBP, EUR or AUD (USD by default)
  --can-i-afford <amount>
                       See your days before and after buying one thing today
  --json               Print the result as JSON, in cents
  --input <file>       Read the numbers from a JSON file, in cents. - for standard input
  -h, --help
  -v, --version

Nothing is saved or sent.
In your browser: https://hoard.scales.baby/#your-numbers
Can I afford this: https://hoard.scales.baby/can-i-afford-this`;

const OPTIONS = {
  cash: { type: "string" },
  bills: { type: "string", multiple: true },
  days: { type: "string" },
  cadence: { type: "string" },
  anchor: { type: "string" },
  today: { type: "string" },
  floor: { type: "string" },
  currency: { type: "string" },
  "can-i-afford": { type: "string" },
  input: { type: "string" },
  json: { type: "boolean" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} as const;

type Numbers = {
  cashCents: number;
  bills: PlannedBill[];
  daysUntilPayday?: number;
  cadence?: string;
  anchor?: string;
  today?: string;
  dailyFloorCents: number;
};

function parse(args: string[]) {
  // Node reads "--cash -50" as two options. Join them, so an overdrawn balance works.
  const joined: string[] = [];
  for (const arg of args) {
    if (/^-[\d.]/.test(arg) && /^--(cash|bills|days|floor|can-i-afford)$/.test(joined.at(-1) ?? "")) joined.push(`${joined.pop()}=${arg}`);
    else joined.push(arg);
  }
  try {
    return parseArgs({ args: joined, options: OPTIONS }).values;
  } catch (error) {
    // The first sentence names the option. The rest is advice about Node's own parser.
    throw new Error(`${(error as Error).message.split(/\. |\n/)[0]}. Run breathing-room --help to see the options.`);
  }
}

type Flags = ReturnType<typeof parse>;

function fromFile(path: string): { numbers: Numbers; currency?: string } {
  const source = path === "-" ? "standard input" : path;
  let text: string;
  try {
    text = readFileSync(path === "-" ? 0 : path, "utf8");
  } catch {
    throw new Error(`Could not read ${source}.`);
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`${source} is not valid JSON.`);
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error(`${source} must hold one JSON object.`);
  const { currency, ...numbers } = data as Numbers & { currency?: unknown };
  // A misspelled dailyFloorCents would otherwise be ignored without a word.
  const known = ["cashCents", "bills", "daysUntilPayday", "cadence", "anchor", "today", "dailyFloorCents"];
  const extra = Object.keys(numbers).find((key) => !known.includes(key));
  if (extra) throw new Error(`"${extra}" is not a known field. Use ${known.join(", ")} or currency.`);
  if (currency !== undefined && typeof currency !== "string") throw new Error("currency must be text, such as USD.");
  return { numbers: { ...numbers, dailyFloorCents: numbers.dailyFloorCents ?? DEFAULT_DAILY_FLOOR_CENTS }, ...(currency !== undefined && { currency }) };
}

/** Both halves of a pay schedule, checked before any questions are asked. */
function readSchedule({ cadence, anchor, days }: Flags) {
  if (cadence === undefined && anchor === undefined) return undefined;
  if (days !== undefined) throw new Error(`Use --days or --${cadence === undefined ? "anchor" : "cadence"}, not both.`);
  if (cadence === undefined) throw new Error("--anchor needs --cadence: weekly, fortnightly or monthly.");
  if (anchor === undefined) throw new Error("--cadence needs --anchor: the date of any payday you know, like 2027-01-01.");
  toDay(anchor, "--anchor");
  return { cadence: parseCadence(cadence), anchor };
}

/** Works out the dates if any were given. Without one, this is the same sum as in 1.1.0. */
function plan(numbers: Numbers): Plan | undefined {
  const hasDate = (bill: unknown) => typeof bill === "object" && bill !== null && ("dueDay" in bill || "dueDate" in bill);
  const { cadence, anchor, today, bills } = numbers;
  if (cadence === undefined && anchor === undefined && today === undefined && !(Array.isArray(bills) && bills.some(hasDate))) return undefined;
  return planUntilPayday({ ...numbers, today: today ?? localDate() } as PlanInput);
}

async function fromFlags(flags: Flags): Promise<Numbers> {
  const bills = flags.bills?.join(",");
  const given = {
    cashCents: flags.cash === undefined ? undefined : parseMoney(flags.cash),
    bills: bills === undefined ? undefined : readBills(bills),
    daysUntilPayday: flags.days === undefined ? undefined : readDays(flags.days),
  };
  const schedule = readSchedule(flags);
  const dailyFloorCents = flags.floor === undefined ? DEFAULT_DAILY_FLOOR_CENTS : parseMoney(flags.floor);
  if (dailyFloorCents < 0) throw new Error("--floor cannot be below zero.");

  const missing = Object.entries({ "--cash": given.cashCents, "--bills": given.bills, "--days or --cadence": given.daysUntilPayday ?? schedule })
    .filter(([, value]) => value === undefined)
    .map(([flag]) => flag);
  if (missing.length && (flags.json || !process.stdin.isTTY)) {
    throw new Error(`Add ${missing.join(", ")}. Run breathing-room --help to see how.`);
  }
  if (!missing.length) return { ...given, ...schedule, dailyFloorCents } as Numbers;

  // Questions go to standard error, so the answer can still be piped somewhere.
  const lines = createInterface({ input: process.stdin, output: process.stderr });
  const closed = new Promise<never>((_, reject) => lines.once("close", () => reject(new Error("Stopped before all the numbers were in."))));
  closed.catch(() => {});
  const ask = (question: string) => Promise.race([lines.question(question), closed]);
  const say = (line: string) => console.error(line);
  try {
    return {
      cashCents: given.cashCents ?? (await askFor(ask, say, "Cash you have today: ", parseMoney)),
      bills: given.bills ?? (await askFor(ask, say, "Bills before payday, soonest first (Rent=1450,Phone=60, or 0): ", readBills)),
      ...(schedule ?? { daysUntilPayday: given.daysUntilPayday ?? (await askFor(ask, say, "Days until payday: ", readDays)) }),
      dailyFloorCents,
    };
  } finally {
    lines.close();
    console.error();
  }
}

async function main(args: string[]): Promise<string> {
  const flags = parse(args);
  if (flags.help) return HELP;
  if (flags.version) return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

  // Read first, so a mistyped price is caught before any questions are asked.
  const price = flags["can-i-afford"] === undefined ? undefined : parseMoney(flags["can-i-afford"]);
  if (price !== undefined && price <= 0) throw new Error("--can-i-afford needs a price above zero.");

  if (flags.today !== undefined) toDay(flags.today, "--today");

  let currency: Currency = parseCurrency(flags.currency ?? "USD");
  let numbers: Numbers;
  if (flags.input === undefined) numbers = await fromFlags(flags);
  else {
    const clash = (["cash", "bills", "days", "cadence", "anchor", "floor"] as const).find((flag) => flags[flag] !== undefined);
    if (clash) throw new Error(`Use --input or --${clash}, not both.`);
    const file = fromFile(flags.input);
    numbers = file.numbers;
    if (flags.currency === undefined && file.currency !== undefined) currency = parseCurrency(file.currency);
  }

  if (flags.today !== undefined) numbers = { ...numbers, today: flags.today };
  const dates = plan(numbers);
  const month = dates ?? (numbers as Known);
  const print = (result: object) => {
    if (!dates) return JSON.stringify({ currency, ...result }, null, 2);
    const { today, nextPayday, daysUntilPayday, paydayToday, laterBills } = dates;
    return JSON.stringify({ currency, today, nextPayday, daysUntilPayday, paydayToday, ...result, laterBills }, null, 2);
  };
  if (price !== undefined) {
    const result = canIAfford(month, price);
    return flags.json ? print(result) : describeAfford(month, result, currency, dates);
  }
  const room = calculateBreathingRoom(month);
  return flags.json ? print(room) : describe(month, room, currency, dates);
}

const args = process.argv.slice(2);
try {
  console.log(await main(args));
} catch (error) {
  const { message } = error as Error;
  if (args.includes("--json")) console.log(JSON.stringify({ error: message }, null, 2));
  else console.error(message);
  process.exitCode = 2;
}
