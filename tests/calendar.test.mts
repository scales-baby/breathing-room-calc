import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { localDate } from "../dist/calendar.js";
import { nextPayday, parseCadence, paydaysBetween, type Cadence, type PaySchedule } from "../dist/index.js";
import { almanac, lands } from "./almanac.mts";

const zone = process.env.TZ;
afterEach(() => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
});

const fortnightly: PaySchedule = { cadence: "fortnightly", anchor: "2027-01-01" };

describe("fortnightly", () => {
  test("January 2027 has 3 paydays, and February carries on from the third", () => {
    assert.deepEqual(paydaysBetween(fortnightly, "2027-01-01", "2027-01-31"), ["2027-01-01", "2027-01-15", "2027-01-29"]);
    assert.deepEqual(paydaysBetween(fortnightly, "2027-02-01", "2027-02-28"), ["2027-02-12", "2027-02-26"]);
  });
  test("a year has 26 or 27 paydays, and two or three months with 3", () => {
    const perMonth = (year: number) => Array.from({ length: 12 }, (_, i) => paydaysBetween(fortnightly, `${year}-${String(i + 1).padStart(2, "0")}-01`, `${year}-${String(i + 1).padStart(2, "0")}-${[31, year % 4 ? 28 : 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][i]}`).length);
    assert.deepEqual(perMonth(2027), [3, 2, 2, 2, 2, 2, 3, 2, 2, 2, 2, 3]);
    assert.equal(paydaysBetween(fortnightly, "2027-01-01", "2027-12-31").length, 27);
    assert.equal(paydaysBetween(fortnightly, "2028-01-01", "2028-12-31").length, 26);
  });
  for (const [today, date, daysUntilPayday, paydayToday] of [
    ["2027-01-01", "2027-01-15", 14, true],
    ["2027-01-02", "2027-01-15", 13, false],
    ["2027-01-14", "2027-01-15", 1, false],
    ["2027-01-15", "2027-01-29", 14, true],
    ["2027-01-28", "2027-01-29", 1, false],
    ["2027-01-29", "2027-02-12", 14, true],
    ["2027-02-13", "2027-02-26", 13, false],
  ] as const) {
    test(`from ${today} the next payday is ${date}`, () => assert.deepEqual(nextPayday(fortnightly, today), { date, daysUntilPayday, paydayToday }));
  }
  test("biweekly means every 2 weeks", () => assert.deepEqual(nextPayday({ ...fortnightly, cadence: "biweekly" }, "2027-01-20"), nextPayday(fortnightly, "2027-01-20")));
});

describe("weekly", () => {
  test("January 2027 has 5 paydays", () => {
    assert.deepEqual(paydaysBetween({ cadence: "weekly", anchor: "2027-01-01" }, "2027-01-01", "2027-01-31"), ["2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"]);
  });
  test("crosses the new year", () => assert.deepEqual(nextPayday({ cadence: "weekly", anchor: "2026-12-04" }, "2026-12-26"), { date: "2027-01-01", daysUntilPayday: 6, paydayToday: false }));
});

describe("monthly", () => {
  test("the 31st uses the last day of a short month, then goes back to the 31st", () => {
    assert.deepEqual(paydaysBetween({ cadence: "monthly", anchor: "2027-01-31" }, "2027-01-01", "2027-06-30"), ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31", "2027-06-30"]);
  });
  test("on 28 February the next one is 31 March", () => {
    assert.deepEqual(nextPayday({ cadence: "monthly", anchor: "2027-01-31" }, "2027-02-28"), { date: "2027-03-31", daysUntilPayday: 31, paydayToday: true });
  });
});

describe("leap day", () => {
  test("a monthly 31st lands on 29 February 2028", () => assert.equal(nextPayday({ cadence: "monthly", anchor: "2028-01-31" }, "2028-02-01").date, "2028-02-29"));
  test("a leap-day anchor comes back on the 29th, and on the 28th in a shorter February", () => {
    assert.deepEqual(paydaysBetween({ cadence: "monthly", anchor: "2028-02-29" }, "2028-02-01", "2028-04-30"), ["2028-02-29", "2028-03-29", "2028-04-29"]);
    assert.equal(nextPayday({ cadence: "monthly", anchor: "2028-02-29" }, "2029-02-01").date, "2029-02-28");
  });
  test("weekly and fortnightly count it as a day", () => {
    assert.equal(nextPayday({ cadence: "weekly", anchor: "2028-02-25" }, "2028-02-26").date, "2028-03-03");
    assert.equal(nextPayday({ cadence: "fortnightly", anchor: "2028-02-18" }, "2028-02-19").date, "2028-03-03");
  });
});

describe("the anchor", () => {
  test("no payday is counted before it, so a first payday in a new job is not guessed at", () => {
    for (const cadence of ["weekly", "fortnightly", "monthly"] as const) {
      assert.deepEqual(nextPayday({ cadence, anchor: "2027-01-28" }, "2026-12-24"), { date: "2027-01-28", daysUntilPayday: 35, paydayToday: false });
    }
  });
  test("one from years ago still lands on the right day", () => assert.equal(nextPayday({ cadence: "fortnightly", anchor: "2007-01-05" }, "2027-01-02").date, "2027-01-08"));
  test("a list that ends before it starts is empty", () => assert.deepEqual(paydaysBetween(fortnightly, "2027-02-01", "2027-01-01"), []));
});

test("every day from 2026 to 2029 matches a calendar walked by hand", () => {
  const days = almanac(2026, 2029);
  for (const anchorAt of [0, 30, 58, 364, 789]) {
    const anchor = days[anchorAt]!;
    const isPayday: Record<Cadence, (i: number) => boolean> = {
      weekly: (i) => i >= anchorAt && (i - anchorAt) % 7 === 0,
      fortnightly: (i) => i >= anchorAt && (i - anchorAt) % 14 === 0,
      monthly: (i) => i >= anchorAt && lands(anchor.day, days[i]!),
    };
    for (const cadence of ["weekly", "fortnightly", "monthly"] as const) {
      for (let i = 0; i < days.length - 40; i++) {
        let next = i + 1;
        while (next < days.length && !isPayday[cadence](next)) next++;
        assert.deepEqual(nextPayday({ cadence, anchor: anchor.date }, days[i]!.date), { date: days[next]!.date, daysUntilPayday: next - i, paydayToday: isPayday[cadence](i) }, `${cadence} from ${anchor.date}, on ${days[i]!.date}`);
      }
    }
  }
});

describe("clock changes", () => {
  // The two changes of 2027 in each zone. Lord Howe Island moves by half an hour.
  const changes: [string, string, string][] = [
    ["America/New_York", "2027-03-14", "2027-11-07"],
    ["Europe/London", "2027-03-28", "2027-10-31"],
    ["Australia/Sydney", "2027-04-04", "2027-10-03"],
    ["Australia/Lord_Howe", "2027-04-04", "2027-10-03"],
  ];
  for (const [timeZone, ...dates] of changes) {
    test(`${timeZone}: the days across each change are whole`, () => {
      process.env.TZ = timeZone;
      const offset = (date: string, hour: number) => new Date(`${date}T${String(hour).padStart(2, "0")}:00:00`).getTimezoneOffset();
      for (const date of dates) {
        assert.notEqual(offset(date, 0), offset(date, 12), "the clocks really do change here");
        const [before = "", after = ""] = paydaysBetween({ cadence: "weekly", anchor: "2027-01-02" }, date, "2027-12-31");
        assert.equal(nextPayday({ cadence: "weekly", anchor: date }, date).daysUntilPayday, 7);
        assert.equal(nextPayday({ cadence: "fortnightly", anchor: date }, date).daysUntilPayday, 14);
        assert.equal(nextPayday({ cadence: "weekly", anchor: before }, before).date, after);
      }
    });
    test(`${timeZone}: today is the local date at every quarter hour around each change`, () => {
      process.env.TZ = timeZone;
      const local = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
      for (const date of dates) {
        const noon = Date.parse(`${date}T12:00:00Z`);
        for (let quarter = -200; quarter <= 200; quarter++) {
          const now = new Date(noon + quarter * 900_000);
          const parts = Object.fromEntries(local.formatToParts(now).map(({ type, value }) => [type, value]));
          assert.equal(localDate(now), `${parts.year}-${parts.month}-${parts.day}`);
        }
      }
    });
  }
});

describe("refuses", () => {
  for (const date of ["2027-02-29", "2027-02-30", "2027-13-01", "2027-00-10", "2027-1-1", "01/01/2027", "2027-01-01T00:00:00Z", "", "0001-01-01", 20270101, null]) {
    test(`${JSON.stringify(date)} as a date`, () => {
      assert.throws(() => nextPayday({ cadence: "weekly", anchor: date as string }, "2027-01-01"), /anchor must be a real date/);
      assert.throws(() => nextPayday(fortnightly, date as string), /today must be a real date/);
    });
  }
  test("a cadence it does not know", () => {
    for (const word of ["daily", "", "semimonthly", null]) assert.throws(() => parseCadence(word as string), /not a supported cadence/);
    assert.deepEqual([" Weekly ", "BIWEEKLY", "monthly"].map(parseCadence), ["weekly", "fortnightly", "monthly"]);
  });
  test("a payday past the year 9999", () => assert.throws(() => nextPayday({ cadence: "weekly", anchor: "9999-12-31" }, "9999-12-31"), /too far ahead/));
});
