# breathing-room-calc

[![Release](https://img.shields.io/github/v/release/scales-baby/breathing-room-calc)](https://github.com/scales-baby/breathing-room-calc/releases/latest)
[![CI](https://github.com/scales-baby/breathing-room-calc/actions/workflows/ci.yml/badge.svg)](https://github.com/scales-baby/breathing-room-calc/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Zero runtime dependencies](https://img.shields.io/badge/runtime_dependencies-0-brightgreen)

**Am I okay until payday?** Put in your cash, your bills and the days left. Get one calm answer, exact to the cent.

[**Try it in your browser with your own numbers**](https://hoard.scales.baby/#your-numbers), or run it here:

```sh
npx -y --allow-remote=all https://github.com/scales-baby/breathing-room-calc/releases/download/v1.0.0/breathing-room-calc-1.0.0.tgz \
  --cash 2400 --bills 1450,60,48 --days 11 --currency SGD
```

```
Roomy. Your bills are covered until payday.

  Cash today      S$2,400.00
  Bills (3)      -S$1,558.00
  Free to spend     S$842.00
  Safe each day      S$76.54  for 11 days

Nothing to fix. Go enjoy your evening.
```

You need Node 22 or later. Your numbers stay on your computer.

It is not on npm yet, so it installs from the GitHub release. npm 12 blocks installs from a URL with `EALLOWREMOTE` unless you pass `--allow-remote=all`. The flag applies to that one command, and npm 10 and 11 accept it too.

## The rule

| State | What it means |
| --- | --- |
| **Tight** | Your cash does not cover the bills due before payday |
| **Snug** | Bills are covered. What is left is under the daily floor, or nothing |
| **Roomy** | Bills are covered, with the daily floor or more for every day |

- Tight is checked first, so a real shortfall is never called Snug or Roomy.
- The daily floor is what an ordinary day needs. It is 20.00 unless you change it. That number is our choice, so set your own.
- The daily amount is rounded down. It never promises a cent you do not have.
- If payday is today (`0` days), today still counts as one day.

When a month is Tight, you see which bills are covered, where the cash runs out and how much to find:

```sh
breathing-room --cash 1500 --bills Rent=1450,Phone=60,Power=48 --days 11
```

```
Tight. $58.00 to find before payday.

  Cash today   $1,500.00
  Bills (3)   -$1,558.00
  To find         $58.00

  Rent   $1,450.00  covered
  Phone     $60.00  $50.00 ready, $10.00 to find
  Power     $48.00  to find

Ask whoever you owe what can move, before the first due date. Other plans can wait.
```

Cash goes to bills in the order you list them, so put the soonest first. Once one falls short, nothing is left for the bills after it.

## Command line

```sh
npm install -g --allow-remote=all https://github.com/scales-baby/breathing-room-calc/releases/download/v1.0.0/breathing-room-calc-1.0.0.tgz
breathing-room
```

With no options it asks for your numbers.

| Option | What it is |
| --- | --- |
| `--cash 2400` | Money you have today. Can be below zero. Leave out pay that has not landed |
| `--bills 1450,60,48` | Bills due before payday. Add names with `Rent=1450,Phone=60`. Use `0` if there are none |
| `--days 11` | Days until payday |
| `--floor 20` | What an ordinary day needs |
| `--currency SGD` | USD, SGD, GBP, EUR or AUD. This changes the symbol and converts nothing |
| `--json` | Print the result as JSON |
| `--input month.json` | Read the numbers from a JSON file. Use `-` for standard input |

Commas separate bills, so write `1450` and not `1,450` inside `--bills`.

## JSON

JSON amounts are whole cents, in and out:

```sh
echo '{
  "cashCents": 150000,
  "bills": [{ "name": "Rent", "amountCents": 145000 }, { "name": "Phone", "amountCents": 6000 }],
  "daysUntilPayday": 11,
  "dailyFloorCents": 2000,
  "currency": "SGD"
}' | breathing-room --input - --json
```

```json
{
  "currency": "SGD",
  "state": "tight",
  "freeToSpendCents": 0,
  "dailySafeCents": 0,
  "shortfallCents": 1000,
  "coveredBills": [
    {
      "name": "Rent",
      "amountCents": 145000
    }
  ],
  "uncoveredBills": [
    {
      "name": "Phone",
      "amountCents": 6000,
      "fundedCents": 5000,
      "shortCents": 1000
    }
  ]
}
```

All three states exit with code 0, because Tight is an answer and not an error. Input that cannot be read exits with code 2 and prints `{"error": "..."}`.

## TypeScript

```sh
npm install --allow-remote=all https://github.com/scales-baby/breathing-room-calc/releases/download/v1.0.0/breathing-room-calc-1.0.0.tgz
```

On npm 12, also add `allow-remote=root` to the `.npmrc` in your project. Without it, later runs of `npm install` and `npm ci` stop with `EALLOWREMOTE`.

```ts
import { calculateBreathingRoom, formatMoney } from "@scales-baby/breathing-room-calc";

const room = calculateBreathingRoom({
  cashCents: 240_000,
  bills: [{ name: "Rent", amountCents: 145_000 }, 6_000, 4_800],
  daysUntilPayday: 11,
  dailyFloorCents: 2_000, // optional
});

room.state; // "roomy"
room.freeToSpendCents; // 84200
formatMoney(room.dailySafeCents, "SGD"); // "S$76.54"
```

It is one pure function, and it runs in browsers too. Amounts that are not whole cents are refused, never rounded.

`parseMoney("1,450.50")` gives `145050`. It refuses text that could mean two amounts, such as `1.200`.

## What the tests hold it to

- Every cent of cash is either on a bill or free to spend.
- Every cent missing is on a bill or the overdraft.
- Another cent of cash never makes the answer worse.
- If you spend the daily amount every day, the bills are still covered on payday.

Each one is checked on thousands of made-up households, and the arithmetic is checked against a second version written in BigInt.

## From the makers of Hoard

[Hoard](https://hoard.scales.baby) is a calm budget app for iPhone with no bank login. The [browser version](https://hoard.scales.baby/#your-numbers) of this sum asks for your planned spending in place of days and a daily floor. The rule is the same.

This is arithmetic, not financial advice.

## Work on it

```sh
git clone https://github.com/scales-baby/breathing-room-calc
cd breathing-room-calc
npm ci
npm test
```

## License

[MIT](LICENSE)
