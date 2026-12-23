import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CURRENCIES, formatMoney, parseCurrency, parseMoney, type Currency } from "../dist/index.js";

describe("formatMoney", () => {
  const cases: [number, Currency, string][] = [
    [158_050, "USD", "$1,580.50"],
    [158_050, "SGD", "S$1,580.50"],
    [158_050, "GBP", "£1,580.50"],
    [158_050, "EUR", "€1,580.50"],
    [158_050, "AUD", "A$1,580.50"],
    [0, "USD", "$0.00"],
    [-0, "USD", "$0.00"],
    [5, "USD", "$0.05"],
    [-5, "SGD", "-S$0.05"],
    [99_999, "USD", "$999.99"],
    [100_000, "USD", "$1,000.00"],
    [-123_456_789, "EUR", "-€1,234,567.89"],
    [Number.MAX_SAFE_INTEGER, "USD", "$90,071,992,547,409.91"],
  ];
  for (const [cents, currency, text] of cases) test(`${cents} in ${currency} is ${text}`, () => assert.equal(formatMoney(cents, currency), text));
  test("dollars by default", () => assert.equal(formatMoney(100), "$1.00"));
  test("refuses part of a cent", () => assert.throws(() => formatMoney(1.5), /whole number/));
  test("refuses an unknown currency", () => {
    assert.throws(() => formatMoney(1, "XYZ" as Currency), /not a supported currency/);
    assert.throws(() => formatMoney(1, "toString" as Currency), /not a supported currency/);
  });
});

describe("parseMoney", () => {
  const good: [string, number][] = [
    ["2400", 240_000],
    ["1200.5", 120_050],
    ["1200.05", 120_005],
    ["1,200.50", 120_050],
    ["1,234,567", 123_456_700],
    [" 60 ", 6_000],
    ["-50", -5_000],
    ["−50", -5_000],
    ["0", 0],
    ["-0", 0],
    ["0.29", 29], // 0.29 * 100 is 28.999999999999996
    ["1.15", 115], // 1.15 * 100 is 114.99999999999999
    ["90071992547409.91", Number.MAX_SAFE_INTEGER],
  ];
  for (const [text, cents] of good) test(`reads "${text}"`, () => assert.ok(Object.is(parseMoney(text), cents)));
  const bad = ["", " ", "abc", "1.200", "1200,50", "1,20", "12,00,000", "0,450", "1.2.3", "1e3", "0x10", "1200.", ".50", "--5", "$5", "90071992547409.92"];
  for (const text of bad) test(`refuses "${text}"`, () => assert.throws(() => parseMoney(text), RangeError));
});

describe("parseCurrency", () => {
  test("reads any case", () => assert.equal(parseCurrency(" sgd "), "SGD"));
  test("reads every supported code", () => assert.deepEqual(CURRENCIES.map(parseCurrency), ["USD", "SGD", "GBP", "EUR", "AUD"]));
  test("lists the choices when it cannot", () => assert.throws(() => parseCurrency("JPY"), /USD, SGD, GBP, EUR, AUD/));
});
