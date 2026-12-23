#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { canIAfford } from "./afford.js";
import { describe, describeAfford } from "./describe.js";
import { calculateBreathingRoom, DEFAULT_DAILY_FLOOR_CENTS, type BreathingRoomInput } from "./engine.js";
import { parseCurrency, parseMoney, type Currency } from "./money.js";
import { askFor, readBills, readDays } from "./read.js";

const HELP = `breathing-room: am I okay until payday?

  breathing-room                     Asks for your numbers
  breathing-room --cash 2400 --bills 1450,60,48 --days 11
  breathing-room --cash 2400 --bills Rent=1450,Phone=60 --days 11 --json
  breathing-room --cash 2400 --bills 1450,60,48 --days 11 --can-i-afford 150

  --cash <amount>      Money you have today. Can be below zero
  --bills <list>       Bills due before payday, soonest first. 0 if there are none
                       Commas separate bills, so write 1450 and not 1,450
  --days <number>      Days until payday. 0 if it is today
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
  floor: { type: "string" },
  currency: { type: "string" },
  "can-i-afford": { type: "string" },
  input: { type: "string" },
  json: { type: "boolean" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} as const;

type Numbers = BreathingRoomInput & { dailyFloorCents: number };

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
  const known = ["cashCents", "bills", "daysUntilPayday", "dailyFloorCents"];
  const extra = Object.keys(numbers).find((key) => !known.includes(key));
  if (extra) throw new Error(`"${extra}" is not a known field. Use ${known.join(", ")} or currency.`);
  if (currency !== undefined && typeof currency !== "string") throw new Error("currency must be text, such as USD.");
  return { numbers: { ...numbers, dailyFloorCents: numbers.dailyFloorCents ?? DEFAULT_DAILY_FLOOR_CENTS }, ...(currency !== undefined && { currency }) };
}

async function fromFlags(flags: Flags): Promise<Numbers> {
  const bills = flags.bills?.join(",");
  const given = {
    cashCents: flags.cash === undefined ? undefined : parseMoney(flags.cash),
    bills: bills === undefined ? undefined : readBills(bills),
    daysUntilPayday: flags.days === undefined ? undefined : readDays(flags.days),
  };
  const dailyFloorCents = flags.floor === undefined ? DEFAULT_DAILY_FLOOR_CENTS : parseMoney(flags.floor);
  if (dailyFloorCents < 0) throw new Error("--floor cannot be below zero.");

  const missing = Object.entries({ "--cash": given.cashCents, "--bills": given.bills, "--days": given.daysUntilPayday })
    .filter(([, value]) => value === undefined)
    .map(([flag]) => flag);
  if (missing.length && (flags.json || !process.stdin.isTTY)) {
    throw new Error(`Add ${missing.join(", ")}. Run breathing-room --help to see how.`);
  }
  if (!missing.length) return { ...given, dailyFloorCents } as Numbers;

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
      daysUntilPayday: given.daysUntilPayday ?? (await askFor(ask, say, "Days until payday: ", readDays)),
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

  let currency: Currency = parseCurrency(flags.currency ?? "USD");
  let numbers: Numbers;
  if (flags.input === undefined) numbers = await fromFlags(flags);
  else {
    const clash = (["cash", "bills", "days", "floor"] as const).find((flag) => flags[flag] !== undefined);
    if (clash) throw new Error(`Use --input or --${clash}, not both.`);
    const file = fromFile(flags.input);
    numbers = file.numbers;
    if (flags.currency === undefined && file.currency !== undefined) currency = parseCurrency(file.currency);
  }

  if (price !== undefined) {
    const result = canIAfford(numbers, price);
    return flags.json ? JSON.stringify({ currency, ...result }, null, 2) : describeAfford(numbers, result, currency);
  }
  const room = calculateBreathingRoom(numbers);
  return flags.json ? JSON.stringify({ currency, ...room }, null, 2) : describe(numbers, room, currency);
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
