# Changelog

## 1.2.0 (2026-12-24)

**New**

- `--cadence weekly`, `fortnightly` (or `biweekly`) and `monthly`, with `--anchor` set to any payday you know. The answer names your next payday and the days until it.
- Months with 3 fortnightly paydays work, and so do the 31st, leap days and clock changes.
- Due dates on bills: `Rent=1450@1` for every month, `Tax=300@2027-01-31` for one date. Only bills due before payday count, and the rest are named under the answer.
- `--today` counts from another date.
- With any of these, `--json` adds `today`, `nextPayday`, `daysUntilPayday`, `paydayToday` and `laterBills`, and a dated bill has its `dueDate`.
- `planUntilPayday`, `nextPayday`, `paydaysBetween` and `parseCadence` for TypeScript and JavaScript.

**Checked**

- Bills across the end of a month. 1.1.0 had no dates: it counted every bill you listed, so it could not drop one, but it left you to work out which were due before payday. Now rent due on 1 January is counted on 24 December when pay comes on 28 January. With no payday it asks for one and does not guess.

**Changed**

- If a bill in your JSON already had a `dueDate` or `dueDay` field, it was ignored before and is used now.

Without the new options, commands and their JSON are the same as in 1.1.0.

## 1.1.0 (2026-12-23)

- `--can-i-afford` and `canIAfford` show your days before and after one purchase.
- README recipes for Raycast, Alfred, hledger and Beancount.

## 1.0.0 (2026-12-23)

- Roomy, Snug or Tight until payday, exact to the cent, on the command line and in TypeScript.
