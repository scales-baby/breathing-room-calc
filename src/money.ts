// Amounts as text. Digits are moved around as text and whole numbers, so no
// amount ever passes through a decimal fraction.

const SYMBOLS = { USD: "$", SGD: "S$", GBP: "£", EUR: "€", AUD: "A$" } as const;

export type Currency = keyof typeof SYMBOLS;
export const CURRENCIES = Object.keys(SYMBOLS) as Currency[];

/** Reads a currency code in any case. */
export function parseCurrency(text: string): Currency {
  const code = CURRENCIES.find((c) => c === text.trim().toUpperCase());
  if (!code) throw new RangeError(`"${text}" is not a supported currency. Use ${CURRENCIES.join(", ")}.`);
  return code;
}

/** 158050 in SGD is S$1,580.50. */
export function formatMoney(cents: number, currency: Currency = "USD"): string {
  if (!Number.isSafeInteger(cents)) throw new TypeError("cents must be a whole number.");
  if (!Object.hasOwn(SYMBOLS, currency)) throw new RangeError(`"${currency}" is not a supported currency.`);
  const digits = String(Math.abs(cents)).padStart(3, "0");
  const units = digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ",");
  return `${cents < 0 ? "-" : ""}${SYMBOLS[currency]}${units}.${digits.slice(-2)}`;
}

/** "1,580.5" is 158050. Text that could mean two amounts, such as "1.200", is refused. */
export function parseMoney(text: string): number {
  const match = /^([-−]?)(\d+|[1-9]\d{0,2}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) throw new RangeError(`"${text}" is hard to read as an amount. Write it like 1200 or 1200.50.`);
  const [, minus, units = "", part = ""] = match;
  const cents = Number(units.replaceAll(",", "")) * 100 + Number(part.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) throw new RangeError(`"${text}" is too large.`);
  return minus && cents ? -cents : cents;
}
