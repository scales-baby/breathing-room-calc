import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBreathingRoom, canIAfford, type BreathingRoomInput, type State } from "../dist/index.js";

const MAX = Number.MAX_SAFE_INTEGER;
// 84,200 is free. At 2,000 a day, 11 days need 22,000 of it, so 62,200 is the last Roomy price.
const MONTH = { cashCents: 240_000, bills: [145_000, 6_000, 4_800], daysUntilPayday: 11 };

describe("the exact cent where the answer changes", () => {
  // name, input, price, then before, after, daily after, shortfall after
  const cases: [string, BreathingRoomInput, number, State, State, number, number][] = [
    ["one cent", MONTH, 1, "roomy", "roomy", 7_654, 0],
    ["the last Roomy price", MONTH, 62_200, "roomy", "roomy", 2_000, 0],
    ["one cent more is Snug", MONTH, 62_201, "roomy", "snug", 1_999, 0],
    ["one cent short of everything free", MONTH, 84_199, "roomy", "snug", 0, 0],
    ["everything that is free", MONTH, 84_200, "roomy", "snug", 0, 0],
    ["one cent more is Tight", MONTH, 84_201, "roomy", "tight", 0, 1],
    ["all the cash", MONTH, 240_000, "roomy", "tight", 0, 155_800],
    ["more than all the cash", MONTH, 240_001, "roomy", "tight", 0, 155_801],
    ["Snug stays Snug", { cashCents: 5_000, bills: [1_000], daysUntilPayday: 9 }, 4_000, "snug", "snug", 0, 0],
    ["Snug to Tight by one cent", { cashCents: 5_000, bills: [1_000], daysUntilPayday: 9 }, 4_001, "snug", "tight", 0, 1],
    ["nothing free to start with", { cashCents: 100, bills: [100], daysUntilPayday: 1 }, 1, "snug", "tight", 0, 1],
    ["Tight already", { cashCents: 10, bills: [20], daysUntilPayday: 1 }, 5, "tight", "tight", 0, 15],
    ["overdrawn already", { cashCents: -10, bills: [], daysUntilPayday: 1 }, 5, "tight", "tight", 0, 15],
    ["payday is today", { cashCents: 2_500, bills: [], daysUntilPayday: 0 }, 500, "roomy", "roomy", 2_000, 0],
    ["payday is today, one cent more", { cashCents: 2_500, bills: [], daysUntilPayday: 0 }, 501, "roomy", "snug", 1_999, 0],
    ["a zero floor stays Roomy to the last cent", { cashCents: 100, bills: [], daysUntilPayday: 5, dailyFloorCents: 0 }, 99, "roomy", "roomy", 0, 0],
    ["a zero floor with nothing left is Snug", { cashCents: 100, bills: [], daysUntilPayday: 5, dailyFloorCents: 0 }, 100, "roomy", "snug", 0, 0],
  ];
  for (const [name, input, price, before, after, daily, short] of cases) {
    test(name, () => {
      const a = canIAfford(input, price);
      assert.deepEqual([a.before.state, a.after.state, a.after.dailySafeCents, a.after.shortfallCents], [before, after, daily, short]);
      assert.equal(a.affordable, after !== "tight");
    });
  }
});

test("the result has exactly the documented fields", () => {
  const input = { cashCents: 150_000, bills: [{ name: "Rent", amountCents: 145_000 }], daysUntilPayday: 2 };
  assert.deepEqual(canIAfford(input, 6_000), {
    priceCents: 6_000,
    affordable: false,
    before: calculateBreathingRoom(input),
    after: {
      state: "tight",
      freeToSpendCents: 0,
      dailySafeCents: 0,
      shortfallCents: 1_000,
      coveredBills: [],
      uncoveredBills: [{ name: "Rent", amountCents: 145_000, fundedCents: 144_000, shortCents: 1_000 }],
    },
  });
});

// The four worked examples printed on https://hoard.scales.baby/can-i-afford-this.
// Its daily amounts and Tight are the same as here. Its other words also weigh the
// price against the free money, so they are not compared.
describe("the same $150 on Hoard's page", () => {
  const days: [string, number, number, number, number, boolean][] = [
    ["bills mostly paid", 1_200, 600, 12, 3_750, true],
    ["a normal week", 900, 600, 10, 1_500, true],
    ["close to payday", 800, 600, 4, 1_250, true],
    ["rent still to come", 1_200, 1_100, 12, 0, false],
  ];
  for (const [name, cash, bills, daysUntilPayday, daily, affordable] of days) {
    test(name, () => {
      const a = canIAfford({ cashCents: cash * 100, bills: [bills * 100], daysUntilPayday }, 15_000);
      assert.deepEqual([a.after.dailySafeCents, a.affordable], [daily, affordable]);
    });
  }
});

test("ten purchases of 0.10 cost exactly 1.00", () => {
  let cashCents = 100;
  for (let i = 0; i < 10; i++) cashCents = canIAfford({ cashCents, bills: [], daysUntilPayday: 1 }, 10).after.freeToSpendCents;
  assert.equal(cashCents, 0);
});

test("the largest price is exact", () => {
  assert.equal(canIAfford({ cashCents: MAX, bills: [], daysUntilPayday: 1 }, MAX - 1).after.freeToSpendCents, 1);
  assert.equal(canIAfford({ cashCents: 0, bills: [], daysUntilPayday: 1 }, MAX).after.shortfallCents, MAX);
});

test("the input is left alone", () => {
  const input = Object.freeze({ ...MONTH, bills: Object.freeze([...MONTH.bills]) });
  assert.equal(canIAfford(input, 1).after.freeToSpendCents, 84_199);
  assert.equal(input.cashCents, 240_000);
});

describe("prices that are refused", () => {
  const bad: [string, unknown, RegExp][] = [
    ["zero", 0, /more than zero/],
    ["negative zero", -0, /more than zero/],
    ["below zero", -1, /more than zero/],
    ["part of a cent", 0.5, /priceCents must be a whole number/],
    ["not a number", NaN, /priceCents/],
    ["endless", Infinity, /priceCents/],
    ["text", "100", /priceCents/],
    ["missing", undefined, /priceCents/],
    ["past the largest exact number", MAX + 1, /priceCents/],
  ];
  for (const [name, price, message] of bad) test(name, () => assert.throws(() => canIAfford(MONTH, price as number), message));
  test("too large to take off the cash", () => {
    assert.throws(() => canIAfford({ cashCents: -1, bills: [], daysUntilPayday: 1 }, MAX), /too large/);
    assert.throws(() => canIAfford({ cashCents: 0, bills: [1], daysUntilPayday: 1 }, MAX), /too large/);
  });
  test("a bad month is refused too", () => {
    assert.throws(() => canIAfford({ ...MONTH, daysUntilPayday: -1 }, 1), /daysUntilPayday/);
    assert.throws(() => canIAfford(null as never, 1), /must be an object/);
  });
});
