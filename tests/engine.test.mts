import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBreathingRoom, DEFAULT_DAILY_FLOOR_CENTS, type BillInput, type BreathingRoomInput, type State } from "../dist/index.js";

const MAX = Number.MAX_SAFE_INTEGER;
const room = (cashCents: number, bills: BillInput[], daysUntilPayday: number, dailyFloorCents?: number) =>
  calculateBreathingRoom({ cashCents, bills, daysUntilPayday, ...(dailyFloorCents !== undefined && { dailyFloorCents }) });

describe("the three states", () => {
  // name, cash, bills, days, floor, then state, free, daily, shortfall
  const cases: [string, number, number[], number, number, State, number, number, number][] = [
    ["plenty left", 240_000, [145_000, 6_000, 4_800], 11, 2_000, "roomy", 84_200, 7_654, 0],
    ["exactly the floor every day", 122_000, [100_000], 11, 2_000, "roomy", 22_000, 2_000, 0],
    ["one cent under the floor in total", 121_999, [100_000], 11, 2_000, "snug", 21_999, 1_999, 0],
    ["one cent over the floor in total", 122_001, [100_000], 11, 2_000, "roomy", 22_001, 2_000, 0],
    ["one cent left", 100_001, [100_000], 11, 2_000, "snug", 1, 0, 0],
    ["cash equals bills", 100_000, [100_000], 11, 2_000, "snug", 0, 0, 0],
    ["one cent short", 99_999, [100_000], 11, 2_000, "tight", 0, 0, 1],
    ["far short", 10_000, [100_000], 11, 2_000, "tight", 0, 0, 90_000],
    ["no bills", 50_000, [], 10, 2_000, "roomy", 50_000, 5_000, 0],
    ["no bills and little cash", 5_000, [], 10, 2_000, "snug", 5_000, 500, 0],
    ["no bills and no cash", 0, [], 10, 2_000, "snug", 0, 0, 0],
    ["no cash with a bill", 0, [1], 10, 2_000, "tight", 0, 0, 1],
    ["a zero floor and one cent", 1, [], 1, 0, "roomy", 1, 1, 0],
    ["a zero floor with less than a cent a day", 1, [], 10, 0, "roomy", 1, 0, 0],
    ["a zero floor with nothing left is still not Roomy", 100, [100], 1, 0, "snug", 0, 0, 0],
    ["a one cent floor", 10, [], 10, 1, "roomy", 10, 1, 0],
    ["a very high floor", 1_000_000, [], 1, MAX, "snug", 1_000_000, 1_000_000, 0],
    ["a high floor never makes covered bills Tight", 100, [100], 30, MAX, "snug", 0, 0, 0],
  ];
  for (const [name, cash, bills, days, floor, state, free, daily, short] of cases) {
    test(name, () => {
      const r = room(cash, bills, days, floor);
      assert.deepEqual([r.state, r.freeToSpendCents, r.dailySafeCents, r.shortfallCents], [state, free, daily, short]);
    });
  }

  test("the floor is 2000 when left out", () => {
    assert.equal(DEFAULT_DAILY_FLOOR_CENTS, 2_000);
    assert.equal(room(20_000, [], 10).state, "roomy");
    assert.equal(room(19_999, [], 10).state, "snug");
  });

  test("the result has exactly the documented fields", () => {
    assert.deepEqual(room(150_000, [{ name: "Rent", amountCents: 145_000 }, 6_000], 11), {
      state: "tight",
      freeToSpendCents: 0,
      dailySafeCents: 0,
      shortfallCents: 1_000,
      coveredBills: [{ name: "Rent", amountCents: 145_000 }],
      uncoveredBills: [{ name: "Bill 2", amountCents: 6_000, fundedCents: 5_000, shortCents: 1_000 }],
    });
  });
});

describe("days until payday", () => {
  test("0 days still leaves today to pay for", () => {
    const r = room(5_000, [], 0);
    assert.deepEqual([r.state, r.dailySafeCents], ["roomy", 5_000]);
    assert.equal(room(1_999, [], 0).state, "snug");
  });
  test("0 days and 1 day read the same", () => assert.deepEqual(room(7_777, [1_234], 0), room(7_777, [1_234], 1)));
  test("0 days with a shortfall is Tight", () => assert.equal(room(10, [20], 0).shortfallCents, 10));
  test("a daily amount is rounded down", () => assert.equal(room(1_000, [], 3).dailySafeCents, 333));
  test("more days than cents gives zero a day", () => assert.equal(room(5, [], 366).dailySafeCents, 0));
  test("more days never turns covered bills into Tight", () => assert.equal(room(100, [100], 100_000).state, "snug"));
});

describe("negative cash", () => {
  test("an overdraft with no bills is Tight by its own size", () => {
    const r = room(-5_000, [], 5);
    assert.deepEqual([r.state, r.shortfallCents, r.uncoveredBills], ["tight", 5_000, []]);
  });
  test("an overdraft adds to the bills", () => {
    const r = room(-5_000, [1_000], 5);
    assert.equal(r.shortfallCents, 6_000);
    assert.deepEqual(r.uncoveredBills, [{ name: "Bill 1", amountCents: 1_000, fundedCents: 0, shortCents: 1_000 }]);
  });
  test("an overdraft funds nothing", () => assert.deepEqual(room(-1, [1, 2], 5).uncoveredBills.map((b) => b.fundedCents), [0, 0]));
  test("one cent below zero is Tight", () => assert.equal(room(-1, [], 5).state, "tight"));
  test("negative zero is plain zero", () => {
    const r = room(-0, [-0], -0, -0);
    assert.deepEqual(r, room(0, [0], 0, 0));
    assert.ok(Object.is(r.freeToSpendCents, 0) && Object.is(r.shortfallCents, 0) && Object.is(r.dailySafeCents, 0));
  });
});

describe("which bills are covered", () => {
  const split = (cash: number, bills: BillInput[]) => {
    const r = room(cash, bills, 10);
    return [r.coveredBills.map((b) => b.amountCents), r.uncoveredBills.map((b) => [b.fundedCents, b.shortCents])];
  };
  test("all covered", () => assert.deepEqual(split(600, [100, 200, 300]), [[100, 200, 300], []]));
  test("cash runs out exactly between two bills", () => assert.deepEqual(split(300, [100, 200, 300]), [[100, 200], [[0, 300]]]));
  test("cash runs out inside a bill", () => assert.deepEqual(split(250, [100, 200, 300]), [[100], [[150, 50], [0, 300]]]));
  test("cash runs out inside the first bill", () => assert.deepEqual(split(40, [100, 200]), [[], [[40, 60], [0, 200]]]));
  test("the last cent of the last bill is missing", () => assert.deepEqual(split(299, [100, 200]), [[100], [[199, 1]]]));
  test("a small later bill does not jump the queue", () => assert.deepEqual(split(100, [150, 50]), [[], [[100, 50], [0, 50]]]));
  test("the order given is the order paid", () => assert.deepEqual(split(100, [50, 150]), [[50], [[50, 100]]]));
  test("order never changes the total to find", () => assert.equal(room(100, [150, 50], 1).shortfallCents, room(100, [50, 150], 1).shortfallCents));
  test("a zero bill is covered, whatever the cash", () => {
    assert.deepEqual(split(0, [0]), [[0], []]);
    assert.deepEqual(split(-10, [5, 0]), [[0], [[0, 5]]]);
  });
  test("bills with the same name stay separate", () => {
    const r = room(100, [{ name: "Loan", amountCents: 100 }, { name: "Loan", amountCents: 100 }], 1);
    assert.deepEqual([r.coveredBills.length, r.uncoveredBills.length], [1, 1]);
  });
  test("a bill without a name is numbered by its place", () => {
    const r = room(999, [1, { amountCents: 2 }, { name: "  ", amountCents: 3 }, { name: " Gym ", amountCents: 4 }], 1);
    assert.deepEqual(r.coveredBills.map((b) => b.name), ["Bill 1", "Bill 2", "Bill 3", "Gym"]);
  });
  test("the input is left alone", () => {
    const input = Object.freeze({ cashCents: 5, bills: Object.freeze([Object.freeze({ name: "A", amountCents: 9 })]), daysUntilPayday: 2 });
    assert.equal(calculateBreathingRoom(input).shortfallCents, 4);
  });
});

describe("very large amounts", () => {
  test("division stays exact at the largest number", () => {
    for (const days of [1, 2, 3, 7, 11, 31, 366, 99_991]) {
      assert.equal(BigInt(room(MAX, [], days).dailySafeCents), BigInt(MAX) / BigInt(days));
    }
  });
  test("bills up to the largest number", () => assert.equal(room(0, [MAX], 1).shortfallCents, MAX));
  test("bills that add up past it are refused", () => assert.throws(() => room(MAX, [MAX, 1], 1), /too large/));
  test("an overdraft that adds up past it is refused", () => assert.throws(() => room(-MAX, [1], 1), /too large/));
});

describe("input that is refused", () => {
  const good = { cashCents: 100, bills: [10], daysUntilPayday: 5, dailyFloorCents: 1 };
  const bad: [string, Record<string, unknown>, RegExp][] = [
    ["cash with a fraction of a cent", { cashCents: 10.5 }, /cashCents must be a whole number/],
    ["cash that is not a number", { cashCents: NaN }, /cashCents/],
    ["endless cash", { cashCents: Infinity }, /cashCents/],
    ["cash as text", { cashCents: "100" }, /cashCents/],
    ["missing cash", { cashCents: undefined }, /cashCents/],
    ["cash past the largest exact number", { cashCents: MAX + 1 }, /cashCents/],
    ["negative days", { daysUntilPayday: -1 }, /daysUntilPayday cannot be below zero/],
    ["half a day", { daysUntilPayday: 1.5 }, /daysUntilPayday/],
    ["missing days", { daysUntilPayday: undefined }, /daysUntilPayday/],
    ["a negative floor", { dailyFloorCents: -1 }, /dailyFloorCents cannot be below zero/],
    ["a floor with a fraction", { dailyFloorCents: 0.1 }, /dailyFloorCents/],
    ["a negative bill", { bills: [1, -1] }, /bills\[1\] cannot be below zero/],
    ["a bill with a fraction", { bills: [0.1] }, /bills\[0\] must be a whole number/],
    ["a bill with no amount", { bills: [{ name: "Rent" }] }, /bills\[0\]\.amountCents/],
    ["an empty bill", { bills: [null] }, /bills\[0\]/],
    ["a gap in the list", { bills: Array(1) }, /bills\[0\]/],
    ["a bill name that is not text", { bills: [{ name: 7, amountCents: 1 }] }, /name must be text/],
    ["bills that are not a list", { bills: 10 }, /bills must be a list/],
    ["missing bills", { bills: undefined }, /bills must be a list/],
  ];
  for (const [name, change, message] of bad) {
    test(name, () => assert.throws(() => calculateBreathingRoom({ ...good, ...change } as BreathingRoomInput), message));
  }
  test("no input at all", () => assert.throws(() => calculateBreathingRoom(null as never), /must be an object/));
});
