// Thousands of made-up households. The seed is fixed, so a failure can be repeated.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBreathingRoom, formatMoney, parseMoney, type BreathingRoom } from "../dist/index.js";

const RUNS = 20_000;

function randomizer(seed: number) {
  // mulberry32
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return (min: number, max: number) => min + Math.floor(next() * (max - min + 1));
}
type Pick = ReturnType<typeof randomizer>;

type Household = { cashCents: number; bills: number[]; daysUntilPayday: number; dailyFloorCents: number };

function household(pick: Pick): Household {
  // Small amounts hit the exact boundaries often. Large ones test the arithmetic.
  const size = [20, 5_000, 500_000, 1_000_000_000_000][pick(0, 3)]!;
  const bills = Array.from({ length: pick(0, 8) }, () => pick(0, size));
  const due = bills.reduce((a, b) => a + b, 0);
  const cashCents = pick(0, 3) ? due + pick(-size, size) : pick(-size, size * 4);
  return { cashCents, bills, daysUntilPayday: pick(0, 45), dailyFloorCents: pick(0, Math.ceil(size / 10)) };
}

function always(name: string, check: (h: Household, r: BreathingRoom, pick: Pick) => void) {
  test(name, () => {
    const pick = randomizer(20_261_223);
    for (let i = 0; i < RUNS; i++) {
      const h = household(pick);
      try {
        check(h, calculateBreathingRoom(h), pick);
      } catch (error) {
        throw new Error(`run ${i}: ${JSON.stringify(h)}`, { cause: error });
      }
    }
  });
}

const sum = (cents: number[]) => cents.reduce((a, b) => a + b, 0);

/** The same rule written another way: count the money out one bill at a time, in BigInt. */
function oracle(h: Household) {
  const days = BigInt(h.daysUntilPayday === 0 ? 1 : h.daysUntilPayday);
  let balance = BigInt(h.cashCents);
  for (const bill of h.bills) balance -= BigInt(bill);
  const free = balance > 0n ? balance : 0n;
  const state = balance < 0n ? "tight" : free > 0n && free >= BigInt(h.dailyFloorCents) * days ? "roomy" : "snug";
  return { state, free: Number(free), daily: Number(free / days), short: Number(balance < 0n ? -balance : 0n) };
}

describe(`${RUNS.toLocaleString("en")} households`, () => {
  always("match the same rule written in BigInt", (h, r) => {
    assert.deepEqual({ state: r.state, free: r.freeToSpendCents, daily: r.dailySafeCents, short: r.shortfallCents }, oracle(h));
  });

  always("every cent of cash is on a bill or free to spend", (h, r) => {
    const onBills = sum(r.coveredBills.map((b) => b.amountCents)) + sum(r.uncoveredBills.map((b) => b.fundedCents));
    assert.equal(onBills + r.freeToSpendCents, Math.max(0, h.cashCents));
  });

  always("every cent missing is on a bill or the overdraft", (h, r) => {
    assert.equal(sum(r.uncoveredBills.map((b) => b.shortCents)) + Math.max(0, -h.cashCents), r.shortfallCents);
  });

  always("cash minus bills is what is free minus what is missing", (h, r) => {
    assert.equal(h.cashCents - sum(h.bills), r.freeToSpendCents - r.shortfallCents);
  });

  always("every bill appears once, and its two parts add up", (h, r) => {
    const names = [...r.coveredBills, ...r.uncoveredBills].map((b) => `${b.name}:${b.amountCents}`).sort();
    assert.deepEqual(names, h.bills.map((cents, i) => `Bill ${i + 1}:${cents}`).sort());
    for (const b of r.uncoveredBills) {
      assert.equal(b.fundedCents + b.shortCents, b.amountCents);
      assert.ok(b.fundedCents >= 0 && b.shortCents > 0);
    }
  });

  always("only the first uncovered bill can be partly funded", (_, r) => {
    assert.ok(r.uncoveredBills.slice(1).every((b) => b.fundedCents === 0));
  });

  always("Tight means a shortfall, and a shortfall means Tight", (_, r) => {
    assert.equal(r.state === "tight", r.shortfallCents > 0);
    if (r.state !== "tight") assert.equal(r.uncoveredBills.length, 0);
    if (r.shortfallCents > 0) assert.equal(r.freeToSpendCents, 0);
  });

  always("spending the daily amount every day never overspends, and wastes under a cent a day", (h, r) => {
    const days = Math.max(1, h.daysUntilPayday);
    const over = r.freeToSpendCents - r.dailySafeCents * days;
    assert.ok(over >= 0 && over < days);
  });

  always("another cent of cash never makes things worse", (h, r) => {
    const rank = { tight: 0, snug: 1, roomy: 2 };
    const more = calculateBreathingRoom({ ...h, cashCents: h.cashCents + 1 });
    assert.ok(rank[more.state] >= rank[r.state]);
    assert.ok(more.dailySafeCents >= r.dailySafeCents && more.shortfallCents <= r.shortfallCents);
    assert.ok(more.coveredBills.length >= r.coveredBills.length);
  });

  always("the order of the bills never changes the state or the totals", (h, r, pick) => {
    const bills = [...h.bills];
    for (let i = bills.length - 1; i > 0; i--) {
      const j = pick(0, i);
      [bills[i], bills[j]] = [bills[j]!, bills[i]!];
    }
    const again = calculateBreathingRoom({ ...h, bills });
    assert.deepEqual([again.state, again.freeToSpendCents, again.dailySafeCents, again.shortfallCents], [r.state, r.freeToSpendCents, r.dailySafeCents, r.shortfallCents]);
  });

  always("finding exactly the shortfall covers every bill", (h, r) => {
    const fixed = calculateBreathingRoom({ ...h, cashCents: h.cashCents + r.shortfallCents });
    assert.equal(fixed.uncoveredBills.length, 0);
    assert.equal(fixed.shortfallCents, 0);
  });
});

test("living through 2,000 months on the daily amount always reaches payday", () => {
  const pick = randomizer(7);
  for (let month = 0; month < 2_000; month++) {
    let cash = pick(0, 600_000);
    let bills = Array.from({ length: pick(0, 6) }, () => pick(1, 120_000));
    let started = false;
    let lastDaily = 0;
    for (let days = pick(1, 31); days > 0; days--) {
      const r = calculateBreathingRoom({ cashCents: cash, bills, daysUntilPayday: days });
      if (!started && r.state === "tight") break;
      // Staying within the daily amount never turns a covered month Tight, and the
      // amount never shrinks on the way.
      assert.notEqual(r.state, "tight");
      if (started) assert.ok(r.dailySafeCents >= lastDaily);
      [started, lastDaily] = [true, r.dailySafeCents];
      cash -= r.dailySafeCents;
      // Some days the next bill leaves the account too.
      if (bills.length && pick(0, 2) === 0) {
        cash -= bills[0]!;
        bills = bills.slice(1);
      }
    }
    if (started) assert.ok(cash >= sum(bills), "the bills still to come are covered on payday");
  }
});

test("20,000 amounts survive being written and read back", () => {
  const pick = randomizer(11);
  for (let i = 0; i < RUNS; i++) {
    const cents = pick(-1, 1) * pick(0, [999, 10_000_000, Number.MAX_SAFE_INTEGER][i % 3]!) || 0;
    assert.equal(parseMoney(formatMoney(cents, "USD").replace("$", "")), cents);
  }
});
