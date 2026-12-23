import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { calculateBreathingRoom, canIAfford, formatMoney, planUntilPayday } from "../dist/index.js";
import { askFor, readBills, readDays } from "../dist/read.js";

// Every test here runs the built command as its own process.
const CLI = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const folder = mkdtempSync(join(tmpdir(), "breathing-room-"));
after(() => rmSync(folder, { recursive: true, force: true }));

function run(args: string[], input = "", env: Record<string, string> = {}) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [CLI, ...args], { input, encoding: "utf8", env: { ...process.env, ...env } });
  return { code: status, out: stdout, err: stderr };
}
function json(args: string[], input?: string) {
  const { code, out, err } = run([...args, "--json"], input);
  assert.equal(err, "", "standard error stays empty with --json");
  return { code, data: JSON.parse(out) };
}
const EXAMPLE = ["--cash", "2400", "--bills", "1450,60,48", "--days", "11"];

describe("--json", () => {
  test("prints what the library returns, and the currency", () => {
    const { code, data } = json([...EXAMPLE, "--currency", "SGD"]);
    assert.equal(code, 0);
    assert.deepEqual(data, { currency: "SGD", ...calculateBreathingRoom({ cashCents: 240_000, bills: [145_000, 6_000, 4_800], daysUntilPayday: 11 }) });
  });
  test("Tight is an answer, not an error", () => {
    const { code, data } = json(["--cash", "1500", "--bills", "Rent=1450,Phone=60", "--days", "11"]);
    assert.equal(code, 0);
    assert.equal(data.state, "tight");
    assert.deepEqual(data.uncoveredBills, [{ name: "Phone", amountCents: 6_000, fundedCents: 5_000, shortCents: 1_000 }]);
  });
  test("a mistake is one JSON object and exit code 2", () => {
    const { code, data } = json(["--cash", "lots", "--bills", "0", "--days", "1"]);
    assert.equal(code, 2);
    assert.match(data.error, /"lots" is hard to read/);
  });
});

describe("flags", () => {
  test("cash can be below zero, with a space or an equals sign", () => {
    for (const cash of [["--cash", "-50"], ["--cash=-50"]]) assert.equal(json([...cash, "--bills", "0", "--days", "3"]).data.shortfallCents, 5_000);
  });
  test("--bills can be repeated", () => assert.equal(json(["--cash", "10", "--bills", "1", "--bills", "Gym=2", "--days", "1"]).data.coveredBills.length, 2));
  test("--floor moves the line between Snug and Roomy", () => {
    assert.equal(json([...EXAMPLE, "--floor", "76.54"]).data.state, "roomy");
    assert.equal(json([...EXAMPLE, "--floor", "76.55"]).data.state, "snug");
  });
  const bad: [string, string[], RegExp][] = [
    ["nothing to work with", [], /Add --cash, --bills, --days/],
    ["a missing flag", ["--cash", "1", "--days", "1"], /Add --bills\./],
    ["empty bills, which are not the same as none", ["--cash", "1", "--bills", "", "--days", "1"], /blank/],
    ["a trailing comma", ["--cash", "1", "--bills", "5,", "--days", "1"], /blank/],
    ["a negative bill", ["--cash", "1", "--bills", "-5", "--days", "1"], /below zero/],
    ["a negative floor", [...EXAMPLE, "--floor", "-5"], /--floor cannot be below zero/],
    ["days that are not whole", ["--cash", "1", "--bills", "0", "--days", "1.5"], /not a number of days/],
    ["negative days", ["--cash", "1", "--bills", "0", "--days", "-1"], /not a number of days/],
    ["an unknown currency", [...EXAMPLE, "--currency", "JPY"], /Use USD/],
    ["an unknown flag", [...EXAMPLE, "--rent", "5"], /--rent.*--help/],
    ["a stray word", [...EXAMPLE, "hello"], /hello/],
  ];
  for (const [name, args, message] of bad) {
    test(`refuses ${name}`, () => {
      const { code, out, err } = run(args);
      assert.equal(code, 2);
      assert.equal(out, "");
      assert.match(err, message);
    });
  }
});

describe("--input", () => {
  const numbers = { cashCents: 150_000, bills: [{ name: "Rent", amountCents: 145_000 }, 6_000], daysUntilPayday: 11 };
  test("reads standard input", () => {
    const { data } = json(["--input", "-"], JSON.stringify({ ...numbers, currency: "gbp" }));
    assert.deepEqual(data, { currency: "GBP", ...calculateBreathingRoom(numbers) });
  });
  test("reads a file, and --currency wins", () => {
    const path = join(folder, "month.json");
    writeFileSync(path, JSON.stringify({ ...numbers, currency: "GBP", dailyFloorCents: 1 }));
    assert.equal(json(["--input", path, "--currency", "AUD"]).data.currency, "AUD");
  });
  const bad: [string, string, RegExp][] = [
    ["text that is not JSON", "{", /not valid JSON/],
    ["a list", "[]", /one JSON object/],
    ["a misspelled field", JSON.stringify({ ...numbers, dailyFloor: 1 }), /"dailyFloor" is not a known field/],
    ["part of a cent", JSON.stringify({ ...numbers, cashCents: 1.5 }), /cashCents must be a whole number/],
    ["a currency that is not text", JSON.stringify({ ...numbers, currency: 1 }), /currency must be text/],
  ];
  for (const [name, input, message] of bad) {
    test(`refuses ${name}`, () => {
      const { code, data } = json(["--input", "-"], input);
      assert.equal(code, 2);
      assert.match(data.error, message);
    });
  }
  test("refuses a file that is not there", () => assert.match(json(["--input", join(folder, "no.json")]).data.error, /Could not read/));
  test("refuses flags that would be ignored", () => assert.match(json(["--input", "-", "--cash", "1"], "{}").data.error, /not both/));
});

describe("--can-i-afford", () => {
  const input = { cashCents: 240_000, bills: [145_000, 6_000, 4_800], daysUntilPayday: 11 };
  const buy = (price: string, base = EXAMPLE) => run([...base, "--can-i-afford", price]);

  test("--json prints what the library returns, and the currency", () => {
    const { code, data } = json([...EXAMPLE, "--currency", "SGD", "--can-i-afford", "150"]);
    assert.equal(code, 0);
    assert.deepEqual(data, { currency: "SGD", ...canIAfford(input, 15_000) });
  });
  test("the JSON has exactly the documented fields, in order", () => {
    const room = ["state", "freeToSpendCents", "dailySafeCents", "shortfallCents", "coveredBills", "uncoveredBills"];
    const { data } = json([...EXAMPLE, "--can-i-afford", "900"]);
    assert.deepEqual(Object.keys(data), ["currency", "priceCents", "affordable", "before", "after"]);
    assert.deepEqual([Object.keys(data.before), Object.keys(data.after)], [room, room]);
    assert.deepEqual(Object.keys(data.after.uncoveredBills[0]), ["name", "amountCents", "fundedCents", "shortCents"]);
    assert.equal(data.affordable, false);
  });
  test("without it, the JSON is the same as in 1.0.0", () => {
    assert.deepEqual(Object.keys(json(EXAMPLE).data), ["currency", "state", "freeToSpendCents", "dailySafeCents", "shortfallCents", "coveredBills", "uncoveredBills"]);
  });
  test("works with --input, --floor and an equals sign", () => {
    const { data } = json(["--input", "-", "--can-i-afford=0.29"], JSON.stringify({ ...input, currency: "GBP" }));
    assert.deepEqual(data, { currency: "GBP", ...canIAfford(input, 29) });
    assert.equal(json([...EXAMPLE, "--floor", "62.90", "--can-i-afford", "150"]).data.after.state, "roomy");
    assert.equal(json([...EXAMPLE, "--floor", "62.91", "--can-i-afford", "150"]).data.after.state, "snug");
  });
  test("the state changes on the exact cent", () => {
    // 842.00 is free, and 11 days at 20.00 need 220.00 of it.
    const after = (price: string) => json([...EXAMPLE, "--can-i-afford", price]).data.after.state;
    assert.deepEqual(["622", "622.01", "842", "842.01"].map(after), ["roomy", "snug", "snug", "tight"]);
  });
  test("60 made-up purchases agree with the library, from typed decimals to JSON", () => {
    for (let i = 1; i <= 60; i++) {
      const [cashCents, bill, priceCents] = [(i * 7_919) % 50_000, (i * 104_729) % 30_000, 1 + ((i * 1_299_709) % 20_000)];
      const typed = (cents: number) => formatMoney(cents).slice(1);
      const { data } = json(["--cash", typed(cashCents), "--bills", typed(bill).replaceAll(",", ""), "--days", String(i % 32), "--can-i-afford", typed(priceCents)]);
      assert.deepEqual(data, { currency: "USD", ...canIAfford({ cashCents, bills: [bill], daysUntilPayday: i % 32 }, priceCents) });
    }
  });

  const bad: [string, string, RegExp][] = [
    ["zero", "0", /price above zero/],
    ["zero with cents", "0.00", /price above zero/],
    ["a negative price", "-5", /price above zero/],
    ["words", "lots", /"lots" is hard to read/],
    ["a blank", "", /hard to read/],
    ["part of a cent", "1.005", /hard to read/],
    ["an amount that could mean two things", "1.200", /hard to read/],
    ["an amount too large to hold", "90071992547409.92", /too large/],
    ["an amount too large to subtract", "90071992547409.91", /too large/],
  ];
  for (const [name, price, message] of bad) {
    test(`refuses ${name}`, () => {
      const base = name.endsWith("subtract") ? ["--cash", "-1", "--bills", "0", "--days", "1"] : EXAMPLE;
      const { code, out, err } = buy(price, base);
      assert.deepEqual([code, out], [2, ""]);
      assert.match(err, message);
      const asJson = json([...base, "--can-i-afford", price]);
      assert.equal(asJson.code, 2);
      assert.deepEqual(Object.keys(asJson.data), ["error"]);
    });
  }
  test("refuses a missing price", () => assert.match(run([...EXAMPLE, "--can-i-afford"]).err, /--can-i-afford.*missing/));
  test("a bad price is caught before the missing numbers are asked for", () => assert.match(run(["--can-i-afford", "0"]).err, /price above zero/));

  test("every answer says it plainly, and exits with 0", () => {
    const cases: [string, string[], RegExp][] = [
      ["150", EXAMPLE, /^Yes\. \$150\.00 fits, and you stay Roomy\.[^]*Safe each day +\$76\.54 +\$62\.90  for 11 days\n\nYour bills stay covered\. Enjoy it/],
      ["700", EXAMPLE, /^It fits, and \$700\.00 takes you from Roomy to Snug\.[^]*under \$20\.00 a day/],
      ["842", EXAMPLE, /from Roomy to Snug\.[^]*Nothing would be left/],
      ["900", EXAMPLE, /^Not before payday\. \$900\.00 would take you from Roomy to Tight, with \$58\.00 to find\.[^]*To find +\$0\.00 +\$58\.00\n[^]*Bills go first\./],
      ["5", ["--cash", "50", "--bills", "10", "--days", "9"], /^Yes\. \$5\.00 fits, and you stay Snug\./],
      ["45", ["--cash", "50", "--bills", "10", "--days", "9"], /from Snug to Tight, with \$5\.00 to find/],
      ["5", ["--cash", "10", "--bills", "20", "--days", "3"], /^Not before payday\. You are already Tight, with \$10\.00 to find before buying anything\.[^]*To find +\$10\.00 +\$15\.00/],
      ["5", ["--cash", "50", "--bills", "0", "--days", "0"], /for 1 day\n\nNo bills are due before payday\. Enjoy it/],
      ["60", ["--cash", "50", "--bills", "0", "--days", "1"], /balance below zero/],
    ];
    for (const [price, base, words] of cases) {
      const { code, out, err } = buy(price, base);
      assert.deepEqual([code, err], [0, ""]);
      assert.match(out, words);
      assert.doesNotMatch(out, /overspent|over budget|fail|bad|warning|should|!/i);
    }
  });
  test("--help shows it and links to the browser version", () => {
    const { out } = run(["--help"]);
    assert.match(out, /--can-i-afford <amount>/);
    assert.ok(out.includes("https://hoard.scales.baby/can-i-afford-this"));
  });
});

describe("--cadence", () => {
  const PAID = ["--cadence", "fortnightly", "--anchor", "2027-01-01"];
  const on = (today: string, extra: string[] = []) => ["--today", today, "--cash", "1000", "--bills", "Rent=600@1,Phone=60@20", ...PAID, ...extra];
  const input = { cashCents: 100_000, bills: [{ name: "Rent", amountCents: 60_000, dueDay: 1 }, { name: "Phone", amountCents: 6_000, dueDay: 20 }], cadence: "fortnightly", anchor: "2027-01-01" } as const;

  test("--json adds the dates around what the library returns", () => {
    const { code, data } = json(on("2027-01-16"));
    const plan = planUntilPayday({ ...input, today: "2027-01-16" });
    assert.equal(code, 0);
    assert.deepEqual(data, { currency: "USD", today: "2027-01-16", nextPayday: "2027-01-29", daysUntilPayday: 13, paydayToday: false, ...calculateBreathingRoom(plan), laterBills: plan.laterBills });
    assert.deepEqual(Object.keys(data), ["currency", "today", "nextPayday", "daysUntilPayday", "paydayToday", "state", "freeToSpendCents", "dailySafeCents", "shortfallCents", "coveredBills", "uncoveredBills", "laterBills"]);
  });
  test("--can-i-afford works on fortnightly pay, on both sides of a third payday", () => {
    const buy = (today: string) => json(on(today, ["--can-i-afford", "500"])).data;
    assert.deepEqual([buy("2027-01-28").affordable, buy("2027-01-29").affordable], [true, false]);
    assert.deepEqual([buy("2027-01-28").nextPayday, buy("2027-01-29").nextPayday], ["2027-01-29", "2027-02-12"]);
    const plan = planUntilPayday({ ...input, today: "2027-01-29" });
    const { today, nextPayday, daysUntilPayday, paydayToday, laterBills } = plan;
    assert.deepEqual(buy("2027-01-29"), { currency: "USD", today, nextPayday, daysUntilPayday, paydayToday, ...canIAfford(plan, 50_000), laterBills });
  });
  test("the words name the next payday, the due dates and what is left out", () => {
    const { code, out, err } = run(on("2027-01-15"));
    assert.deepEqual([code, err], [0, ""]);
    assert.match(out, /^Roomy\.[^]*for 14 days\n\n  Phone  \$60\.00  due Wed 20 Jan 2027\n[^]*\nNext payday: Fri 29 Jan 2027, in 14 days\.\nToday is a payday too\.[^\n]*\nNot counted, due on payday or later: Rent \(Mon 1 Feb 2027\)\.\n$/);
    assert.match(run(on("2027-01-28")).out, /Next payday: Fri 29 Jan 2027, tomorrow\.\n/);
    assert.match(run(on("2027-01-28", ["--can-i-afford", "5"])).out, /Next payday: Fri 29 Jan 2027, tomorrow\./);
  });
  test("Tight shows the due dates too", () => {
    const { out } = run(["--today", "2027-01-29", "--cash", "500", "--bills", "Rent=600@1,Gym=5@31", ...PAID]);
    assert.match(out, /^Tight\.[^]*Gym +\$5\.00  covered, due Sun 31 Jan 2027\n  Rent +\$600\.00  \$495\.00 ready, \$105\.00 to find, due Mon 1 Feb 2027\n/);
    assert.doesNotMatch(out, /overspent|over budget|fail|bad|warning|should|!/i);
  });
  test("biweekly and any case are read as fortnightly", () => {
    assert.deepEqual(json(["--today", "2027-01-16", "--cash", "1", "--bills", "0", "--cadence", "BiWeekly", "--anchor", "2027-01-01"]).data.nextPayday, "2027-01-29");
  });
  test("rent on 1 January is counted on 24 December", () => {
    const base = ["--today", "2026-12-24", "--cash", "2000", "--bills", "Rent=1800@2027-01-01"];
    for (const paid of [["--cadence", "monthly", "--anchor", "2027-01-28"], ["--days", "35"]]) {
      const { data } = json([...base, ...paid]);
      assert.deepEqual([data.nextPayday, data.daysUntilPayday, data.freeToSpendCents, data.state], ["2027-01-28", 35, 20_000, "snug"]);
    }
    assert.match(json(base).data.error, /Add --days or --cadence\./);
  });
  test("--input takes the same fields, and --today wins", () => {
    const file = JSON.stringify({ ...input, today: "2027-01-16", currency: "GBP" });
    assert.equal(json(["--input", "-"], file).data.nextPayday, "2027-01-29");
    assert.equal(json(["--input", "-", "--today", "2027-01-30"], file).data.nextPayday, "2027-02-12");
  });
  test("without --today it counts from the local date", () => {
    for (const TZ of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
      const local = () => {
        const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
        return `${parts.year}-${parts.month}-${parts.day}`;
      };
      const before = local();
      const { today } = JSON.parse(run(["--cash", "1", "--bills", "0", ...PAID, "--json"], "", { TZ }).out);
      assert.ok([before, local()].includes(today), `${TZ}: ${today}`);
    }
  });

  const NOW = ["--today", "2027-01-16", "--cash", "1", "--bills", "0"];
  const bad: [string, string[], RegExp][] = [
    ["a cadence without an anchor", [...NOW, "--cadence", "weekly"], /--cadence needs --anchor/],
    ["an anchor without a cadence", [...NOW, "--anchor", "2027-01-01"], /--anchor needs --cadence/],
    ["days and a cadence", [...NOW, ...PAID, "--days", "3"], /Use --days or --cadence, not both/],
    ["a cadence it does not know", [...NOW, "--cadence", "daily", "--anchor", "2027-01-01"], /"daily" is not a supported cadence/],
    ["an anchor that is not a real date", [...NOW, "--cadence", "weekly", "--anchor", "2027-02-30"], /--anchor must be a real date/],
    ["a today that is not a real date", ["--today", "tomorrow", "--cash", "1", "--bills", "0", "--days", "1"], /--today must be a real date/],
    ["a due day past 31", ["--cash", "1", "--bills", "5@32", "--days", "1"], /"32" must be a real date/],
    ["a blank due date", ["--cash", "1", "--bills", "5@", "--days", "1"], /must be a real date/],
    ["two due dates on one bill", ["--cash", "1", "--bills", "5@1@2", "--days", "1"], /more than one @/],
    ["--input with a cadence flag", ["--input", "-", "--cadence", "weekly"], /Use --input or --cadence, not both/],
  ];
  for (const [name, args, message] of bad) {
    test(`refuses ${name}`, () => {
      const { code, out, err } = run(args);
      assert.deepEqual([code, out], [2, ""]);
      assert.match(err, message);
    });
  }
});

describe("the words", () => {
  const say = (cash: string, bills: string, days = "11") => run(["--cash", cash, "--bills", bills, "--days", days, "--currency", "SGD"]).out;
  test("Roomy", () => assert.match(say("2400", "1450,60,48"), /^Roomy\. Your bills are covered[^]*S\$842\.00[^]*S\$76\.54  for 11 days/));
  test("Snug", () => assert.match(say("1700", "1450,60,48"), /^Snug\. Your bills are covered[^]*under S\$20\.00 a day/));
  test("Snug with nothing over", () => assert.match(say("100", "100", "0"), /^Snug\.[^]*for 1 day\n[^]*exactly what you have/));
  test("Tight shows what is covered, what is ready and what to find", () => {
    const out = say("1500", "Rent=1450,Phone=60,Power=48");
    assert.match(out, /^Tight\. S\$58\.00 to find before payday/);
    assert.match(out, /Rent +S\$1,450\.00  covered/);
    assert.match(out, /Phone +S\$60\.00  S\$50\.00 ready, S\$10\.00 to find/);
    assert.match(out, /Power +S\$48\.00  to find/);
  });
  test("an overdraft has its own line", () => assert.match(say("-50", "0"), /Balance below zero  S\$50\.00/));
  test("Tight never blames anyone", () => {
    assert.doesNotMatch(say("-50", "Rent=1450") + say("5", "10"), /overspent|over budget|fail|bad|warning|should|!/i);
  });
  test("control characters in a name are not printed", () => {
    const input = JSON.stringify({ cashCents: 0, bills: [{ name: "Rent\u001b[2J", amountCents: 1 }], daysUntilPayday: 1 });
    assert.ok(!run(["--input", "-"], input).out.includes("\u001b"));
  });
  test("--help links to the browser version", () => assert.ok(run(["--help"]).out.includes("https://hoard.scales.baby/#your-numbers")));
  test("--version matches the package", () => {
    const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    assert.equal(run(["--version"]).out, `${version}\n`);
  });
});

describe("reading answers", () => {
  test("bills with and without names", () => {
    assert.deepEqual(readBills("Rent = 1450, 60.50"), [{ name: "Rent", amountCents: 145_000 }, { amountCents: 6_050 }]);
  });
  test("bills with due dates", () => {
    assert.deepEqual(readBills("Rent=1450@1, 60 @ 2027-01-05,a@b=5"), [{ name: "Rent", amountCents: 145_000, dueDay: 1 }, { amountCents: 6_000, dueDate: "2027-01-05" }, { name: "a@b", amountCents: 500 }]);
  });
  test("0 means no bills", () => assert.deepEqual(readBills(" 0 "), []));
  test("days", () => assert.deepEqual(["0", " 11 "].map(readDays), [0, 11]));
  test("asks again until the answer is clear", async () => {
    const answers = ["", "soon", "11"];
    const said: string[] = [];
    const days = await askFor(async () => answers.shift()!, (line) => said.push(line), "Days? ", readDays);
    assert.equal(days, 11);
    assert.equal(said.length, 2);
  });
});

test("the package has no runtime dependencies", () => {
  assert.deepEqual(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).dependencies, {});
});
