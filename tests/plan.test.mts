import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateBreathingRoom, canIAfford, paydaysBetween, planUntilPayday, type PaySchedule, type PlanInput, type PlannedBill } from "../dist/index.js";
import { almanac, lands, lengthOf, written } from "./almanac.mts";

const rent = { name: "Rent", amountCents: 180_000, dueDay: 1 };
const base = { today: "2026-12-24", cashCents: 200_000, bills: [rent] as PlannedBill[] };

describe("24 December, with rent due on 1 January", () => {
  const counted = [{ name: "Rent", amountCents: 180_000, dueDate: "2027-01-01" }];
  test("a payday on 28 January counts the rent", () => {
    const plan = planUntilPayday({ ...base, cadence: "monthly", anchor: "2027-01-28" });
    assert.deepEqual([plan.nextPayday, plan.daysUntilPayday, plan.bills], ["2027-01-28", 35, counted]);
    const room = calculateBreathingRoom(plan);
    assert.deepEqual([room.state, room.freeToSpendCents, room.dailySafeCents], ["snug", 20_000, 571]);
    assert.deepEqual(room.coveredBills, counted);
  });
  test("so do 35 days, and a full due date", () => {
    assert.deepEqual(planUntilPayday({ ...base, daysUntilPayday: 35 }).bills, counted);
    assert.deepEqual(planUntilPayday({ ...base, bills: counted, daysUntilPayday: 35 }).bills, counted);
  });
  test("a payday on 28 December leaves it for the next pay, and says so", () => {
    const plan = planUntilPayday({ ...base, cadence: "monthly", anchor: "2026-11-28" });
    assert.deepEqual([plan.nextPayday, plan.bills, plan.laterBills], ["2026-12-28", [], counted]);
  });
  test("with no payday it refuses, and never guesses the end of the month", () => {
    assert.throws(() => planUntilPayday(base as unknown as PlanInput), /Add cadence and anchor, or daysUntilPayday/);
  });
});

describe("96 bills across the end of a month", () => {
  // The last days of 12 months, a bill early in the next month, and pay on the 28th of it.
  for (let i = 0; i < 12; i++) {
    const [year, month] = i === 0 ? [2026, 12] : [2027, i];
    const [nextYear, nextMonth] = i === 0 ? [2027, 1] : [2027, i + 1];
    for (const daysLeft of [0, 1, 7, 14]) {
      for (const dueDay of [1, 5]) {
        const today = written(year, month, lengthOf(year, month) - daysLeft);
        const dueDate = written(nextYear, nextMonth, dueDay);
        test(`on ${today}, a bill due ${dueDate} is counted`, () => {
          const input = { today, bills: [{ name: "Rent", amountCents: 180_000, dueDay }], cadence: "monthly", anchor: written(nextYear, nextMonth, 28) } as const;
          const plan = planUntilPayday({ ...input, cashCents: 180_000 });
          assert.deepEqual(plan.bills, [{ name: "Rent", amountCents: 180_000, dueDate }]);
          assert.equal(plan.daysUntilPayday, daysLeft + 28);
          assert.equal(calculateBreathingRoom(plan).state, "snug");
          assert.equal(calculateBreathingRoom(planUntilPayday({ ...input, cashCents: 179_999 })).shortfallCents, 1);
        });
      }
    }
  }
});

const SCHEDULES: PaySchedule[] = [
  { cadence: "weekly", anchor: "2026-12-04" },
  { cadence: "fortnightly", anchor: "2026-12-04" },
  { cadence: "monthly", anchor: "2026-12-28" },
  { cadence: "monthly", anchor: "2026-12-31" },
];

describe("a year and more of days", () => {
  const days = almanac(2026, 2028);
  const at = new Map(days.map(({ date }, i) => [date, i]));

  for (const schedule of SCHEDULES) {
    const name = `${schedule.cadence} from ${schedule.anchor}`;
    test(`${name}: every bill day, on every day, matches a calendar walked by hand`, () => {
      const bills = Array.from({ length: 31 }, (_, i) => ({ name: `Day ${i + 1}`, amountCents: 1, dueDay: i + 1 }));
      let checked = 0;
      for (let i = at.get("2026-12-04")!; i <= at.get("2028-03-31")!; i++) {
        const plan = planUntilPayday({ today: days[i]!.date, cashCents: 0, bills, ...schedule });
        const window = days.slice(i, i + plan.daysUntilPayday);
        const expected = window.flatMap((day) => bills.filter((bill) => lands(bill.dueDay, day)).map((bill) => `${bill.name} ${day.date}`));
        assert.deepEqual(plan.bills.map((bill) => `${bill.name} ${bill.dueDate}`).sort(), expected.sort(), days[i]!.date);
        const seen = new Set([...plan.bills, ...plan.laterBills].map((bill) => bill.name));
        assert.equal(seen.size, 31, "a bill that is not counted is listed as later");
        checked += expected.length;
      }
      assert.ok(checked > 1_000);
    });

    test(`${name}: from payday to payday, every bill of the year is counted exactly once`, () => {
      const starts = paydaysBetween(schedule, "2026-12-04", "2028-02-15");
      const bills = [1, 15, 28, 29, 30, 31].map((dueDay) => ({ name: `Day ${dueDay}`, amountCents: 1, dueDay }));
      const counted = starts.flatMap((today) => planUntilPayday({ today, cashCents: 0, bills, ...schedule }).bills.map((bill) => `${bill.name} ${bill.dueDate}`));
      const year = days.filter(({ date }) => date.startsWith("2027"));
      const expected = year.flatMap((day) => bills.filter((bill) => lands(bill.dueDay, day)).map((bill) => `${bill.name} ${day.date}`));
      assert.equal(expected.length, 72);
      assert.deepEqual(counted.filter((bill) => / 2027-/.test(bill)).sort(), expected.sort());
    });
  }
});

describe("which bills count", () => {
  const plan = (bills: PlannedBill[], extra: object = {}) => planUntilPayday({ today: "2027-01-15", cashCents: 0, bills, cadence: "fortnightly", anchor: "2027-01-01", ...extra } as PlanInput);
  const dates = (bills: { dueDate?: string }[]) => bills.map((bill) => bill.dueDate);

  test("due today counts, the day before payday counts, and payday itself does not", () => {
    const due = ["2027-01-15", "2027-01-28", "2027-01-29"].map((dueDate) => ({ amountCents: 1, dueDate }));
    assert.deepEqual([dates(plan(due).bills), dates(plan(due).laterBills)], [["2027-01-15", "2027-01-28"], ["2027-01-29"]]);
  });
  test("a date that has passed still counts", () => assert.equal(plan([{ amountCents: 1, dueDate: "2027-01-02" }]).bills.length, 1));
  test("a long wait counts a monthly bill each time it is due", () => {
    assert.deepEqual(dates(plan([rent], { today: "2026-12-24", anchor: "2027-02-05" }).bills), ["2027-01-01", "2027-02-01"]);
  });
  test("a bill on the 31st is counted in a short month", () => {
    assert.deepEqual(dates(plan([{ amountCents: 1, dueDay: 31 }], { today: "2027-02-20" }).bills), []);
    assert.deepEqual(dates(plan([{ amountCents: 1, dueDay: 31 }], { today: "2027-02-26" }).bills), ["2027-02-28"]);
    assert.deepEqual(dates(plan([{ amountCents: 1, dueDay: 31 }], { today: "2028-02-28", anchor: "2028-02-18" }).bills), ["2028-02-29"]);
  });
  test("soonest first, with undated bills ahead of them, and names keep their place in the list", () => {
    const { bills } = plan([{ amountCents: 3, dueDate: "2027-01-28" }, 1, { amountCents: 2, dueDay: 20 }]);
    assert.deepEqual(bills, [{ name: "Bill 2", amountCents: 1 }, { name: "Bill 3", amountCents: 2, dueDate: "2027-01-20" }, { name: "Bill 1", amountCents: 3, dueDate: "2027-01-28" }]);
  });
  test("with payday today, today's bills count", () => {
    const { bills, laterBills, nextPayday } = planUntilPayday({ today: "2027-01-01", cashCents: 0, daysUntilPayday: 0, bills: [rent, { ...rent, dueDay: 2 }] });
    assert.deepEqual([nextPayday, dates(bills), dates(laterBills)], ["2027-01-01", ["2027-01-01"], ["2027-01-02"]]);
  });
  test("the input is left as it was", () => {
    const bills = Object.freeze([Object.freeze({ amountCents: 2, dueDay: 28 }), Object.freeze({ amountCents: 1, dueDay: 16 })]);
    assert.equal(plan(bills as unknown as PlannedBill[]).bills.length, 2);
  });
});

describe("can I afford it on fortnightly pay", () => {
  const month = (today: string) => planUntilPayday({ today, cashCents: 100_000, bills: [{ name: "Phone", amountCents: 60_000, dueDay: 1 }], cadence: "fortnightly", anchor: "2027-01-01" });
  test("before the third payday of January, the February bill is not due yet", () => {
    const { affordable, after } = canIAfford(month("2027-01-20"), 50_000);
    assert.deepEqual([affordable, after.state, after.dailySafeCents], [true, "roomy", 5_555]);
  });
  test("from the third payday, it is", () => {
    const { affordable, after } = canIAfford(month("2027-01-29"), 50_000);
    assert.deepEqual([affordable, after.shortfallCents], [false, 10_000]);
    assert.equal(after.uncoveredBills[0]!.dueDate, "2027-02-01");
  });
});

describe("refuses", () => {
  const good = { today: "2027-01-15", cashCents: 0, bills: [] as unknown[], daysUntilPayday: 3 };
  const bad: [string, unknown, RegExp][] = [
    ["nothing", null, /must be an object/],
    ["a missing today", { ...good, today: undefined }, /today must be a real date/],
    ["bills that are not a list", { ...good, bills: "1" }, /bills must be a list/],
    ["days and a cadence", { ...good, cadence: "weekly", anchor: "2027-01-01" }, /not both/],
    ["a cadence alone", { ...good, daysUntilPayday: undefined, cadence: "weekly" }, /needs an anchor/],
    ["an anchor alone", { ...good, daysUntilPayday: undefined, anchor: "2027-01-01" }, /needs a cadence/],
    ["days below zero", { ...good, daysUntilPayday: -1 }, /cannot be below zero/],
    ["days past the year 9999", { ...good, daysUntilPayday: Number.MAX_SAFE_INTEGER }, /too far ahead/],
    ["two kinds of due date", { ...good, bills: [{ amountCents: 1, dueDay: 1, dueDate: "2027-01-01" }] }, /bills\[0\] has both/],
    ["a due date that is not real", { ...good, bills: [{ amountCents: 1, dueDate: "2027-02-30" }] }, /bills\[0\]\.dueDate must be a real date/],
    ["a due date that is not text", { ...good, bills: [{ amountCents: 1, dueDate: 1 }] }, /bills\[0\]\.dueDate must be text/],
    ...[0, 32, 1.5, "1", null].map((dueDay): [string, unknown, RegExp] => [`${JSON.stringify(dueDay)} as a due day`, { ...good, bills: [{ amountCents: 1, dueDay }] }, /from 1 to 31/]),
  ];
  for (const [name, input, message] of bad) test(name, () => assert.throws(() => planUntilPayday(input as PlanInput), message));
});
