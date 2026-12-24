# breathing-room-calc

[![Release](https://img.shields.io/github/v/release/scales-baby/breathing-room-calc)](https://github.com/scales-baby/breathing-room-calc/releases/latest)
[![CI](https://github.com/scales-baby/breathing-room-calc/actions/workflows/ci.yml/badge.svg)](https://github.com/scales-baby/breathing-room-calc/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Zero runtime dependencies](https://img.shields.io/badge/runtime_dependencies-0-brightgreen)

**Am I okay until payday?** Put in your cash, your bills and the days left. Get one calm answer, exact to the cent.

**Try it in the browser or on iPhone**

| Where | What you get |
| --- | --- |
| [Breathing Room](https://hoard.scales.baby/#your-numbers) | This sum in your browser, with your own numbers |
| [Can I afford this?](https://hoard.scales.baby/can-i-afford-this) | What one purchase leaves for each day until payday |
| [Singapore rent vs salary](https://hoard.scales.baby/singapore-rent-vs-salary-calculator) | What a rent leaves from your pay after CPF |
| [Payday style quiz](https://hoard.scales.baby/payday-check) | Four taps, about 20 seconds, just for fun |
| [**Hoard on the App Store**](https://apps.apple.com/app/id6787685706?pt=127315375&ct=github-breathing-room&mt=8) | A calm budget app for iPhone. Free to download, no account, no bank login |

The web tools are free, with no sign-up. What you type is not saved or sent.

**Or run it here:**

```sh
npx -y --allow-remote=all https://github.com/scales-baby/breathing-room-calc/releases/download/v1.2.0/breathing-room-calc-1.2.0.tgz \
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

Thinking of buying something? Add `--can-i-afford 700` to [see your days before and after](#can-i-afford-this).

You need Node 22 or later. Your numbers stay on your computer.

It is not on npm yet, so it installs from the GitHub release. npm 12 blocks installs from a URL with `EALLOWREMOTE` unless you pass `--allow-remote=all`. The flag applies to that one command, and npm 10 and 11 accept it too.

## New in v1.2.0

- **Paid weekly, every 2 weeks or monthly?** Add `--cadence` and it [finds your next payday](#paid-weekly-every-2-weeks-or-monthly) and counts the days for you.
- **Months with 3 paychecks work.** Fortnightly pay is counted every 14 days, not twice a month, so the extra payday lands on the right date.
- **Bills are safe across the end of a month.** Give a bill a [due date](#due-dates) and it counts if it falls before payday. On 24 December, with pay on 28 January, rent due on 1 January is counted.
- **425 tests, all passing.** See [what they hold it to](#what-the-tests-hold-it-to).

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

## Can I afford this?

Add a price to see what one purchase, paid in full today, does to your days until payday:

```sh
breathing-room --cash 2400 --bills 1450,60,48 --days 11 --can-i-afford 700
```

```
It fits, and $700.00 takes you from Roomy to Snug.

                   Before    After
  Breathing Room    Roomy     Snug
  Free to spend   $842.00  $142.00
  Safe each day    $76.54   $12.90  for 11 days

Your bills stay covered. It leaves under $20.00 a day, so payday may be a kinder time.
```

The price comes off your cash and the same rule runs again. At $622.00 you would still be Roomy. Above $842.00 a bill would be short, so the answer is to wait until payday.

No terminal? Use [Can I afford this?](https://hoard.scales.baby/can-i-afford-this) in your browser. With the same numbers and no savings goal, its daily amounts match these to the cent, and it calls the same purchases Tight. It has an extra word, Steady, and also looks at how much of your free money the price takes, so its word can differ from this one.

## Paid weekly, every 2 weeks or monthly

Give it how often you are paid and the date of any payday you know. It counts the days for you:

```sh
breathing-room --cash 2400 --bills Rent=1450@1,Phone=60@20 --cadence fortnightly --anchor 2027-01-01 --today 2027-01-20
```

```
Roomy. Your bills are covered until payday.

  Cash today     $2,400.00
  Bills (1)        -$60.00
  Free to spend  $2,340.00
  Safe each day    $260.00  for 9 days

  Phone  $60.00  due Wed 20 Jan 2027

Nothing to fix. Go enjoy your evening.

Next payday: Fri 29 Jan 2027, in 9 days.
Not counted, due on payday or later: Rent (Mon 1 Feb 2027).
```

Leave out `--today` to count from today.

| `--cadence` | Your paydays |
| --- | --- |
| `weekly` | Every 7 days from the anchor |
| `fortnightly` or `biweekly` | Every 14 days from the anchor, not twice a month |
| `monthly` | The anchor's day of every month. The 31st becomes 28 February, then 31 March |

- Some months hold 3 fortnightly paydays. From 1 January 2027 they fall on 1, 15 and 29 January, then 12 and 26 February.
- Paydays are counted as dates, not hours, so a clock change never moves one.
- No payday is counted before the anchor. If a new job first pays on 28 January, use that date.
- On a payday it counts to the next one. If today's pay has not landed, leave it out of your cash, or use `--days 0` to look at today only.
- Weekends and public holidays do not move a payday here. If yours moves, use `--days`.

### Due dates

`Rent=1450@1` is due on the 1st of every month. `Tax=300@2027-01-31` is due once. Only bills due before payday count, and the ones due on payday or later are named under the answer, so none goes missing without a word.

The count goes straight through the end of a month. On 24 December, with pay on 28 January, rent due on 1 January is counted:

```sh
breathing-room --cash 2000 --bills Rent=1800@1 --cadence monthly --anchor 2027-01-28 --today 2026-12-24
```

```
Snug. Your bills are covered until payday.

  Cash today      $2,000.00
  Bills (1)      -$1,800.00
  Free to spend     $200.00
  Safe each day       $5.71  for 35 days

  Rent  $1,800.00  due Fri 1 Jan 2027

That is under $20.00 a day. A bill that can move past payday would help.

Next payday: Thu 28 Jan 2027, in 35 days.
```

- A bill due today counts. So does a full date that has passed, because if you listed it you still owe it.
- `@1` means the next 1st, today included. If last month's is still unpaid, list it as well without a date.
- A bill with no date is always counted as due before payday.
- Due dates work with `--days` too.

## Command line

```sh
npm install -g --allow-remote=all https://github.com/scales-baby/breathing-room-calc/releases/download/v1.2.0/breathing-room-calc-1.2.0.tgz
breathing-room
```

With no options it asks for your numbers.

| Option | What it is |
| --- | --- |
| `--cash 2400` | Money you have today. Can be below zero. Leave out pay that has not landed |
| `--bills 1450,60,48` | Bills due before payday. Add names with `Rent=1450,Phone=60` and [due dates](#due-dates) with `Rent=1450@1`. Use `0` if there are none |
| `--days 11` | Days until payday |
| `--cadence fortnightly` | In place of `--days`: `weekly`, `fortnightly` or `monthly`. Needs `--anchor` |
| `--anchor 2027-01-01` | Any payday you know, last or next |
| `--today 2027-01-20` | Count from this date and not from today |
| `--floor 20` | What an ordinary day needs |
| `--currency SGD` | USD, SGD, GBP, EUR or AUD. This changes the symbol and converts nothing |
| `--can-i-afford 150` | See your days before and after buying one thing today |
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

With `--can-i-afford`, you get `before` and `after`, each with the fields above:

```sh
breathing-room --cash 1000 --bills Rent=800 --days 5 --can-i-afford 50 --json
```

```json
{
  "currency": "USD",
  "priceCents": 5000,
  "affordable": true,
  "before": {
    "state": "roomy",
    "freeToSpendCents": 20000,
    "dailySafeCents": 4000,
    "shortfallCents": 0,
    "coveredBills": [
      {
        "name": "Rent",
        "amountCents": 80000
      }
    ],
    "uncoveredBills": []
  },
  "after": {
    "state": "roomy",
    "freeToSpendCents": 15000,
    "dailySafeCents": 3000,
    "shortfallCents": 0,
    "coveredBills": [
      {
        "name": "Rent",
        "amountCents": 80000
      }
    ],
    "uncoveredBills": []
  }
}
```

`affordable` is `true` when every bill is still covered after buying it. That includes Snug, so read `after.state` if you want to stay Roomy.

With a cadence, a due date or `today`, the result also has the dates it used:

```sh
breathing-room --cash 1000 --bills Phone=60@20 --cadence fortnightly --anchor 2027-01-01 --today 2027-01-16 --json
```

```json
{
  "currency": "USD",
  "today": "2027-01-16",
  "nextPayday": "2027-01-29",
  "daysUntilPayday": 13,
  "paydayToday": false,
  "state": "roomy",
  "freeToSpendCents": 94000,
  "dailySafeCents": 7230,
  "shortfallCents": 0,
  "coveredBills": [
    {
      "name": "Phone",
      "amountCents": 6000,
      "dueDate": "2027-01-20"
    }
  ],
  "uncoveredBills": [],
  "laterBills": []
}
```

`paydayToday` is `true` when today is a payday as well. `laterBills` holds the bills due on payday or later, which are not counted. In an `--input` file the fields are `cadence`, `anchor` and `today`, and a bill can have `"dueDay": 1` or `"dueDate": "2027-01-31"`. Without any of these, the JSON is the same as in 1.1.0.

All three states exit with code 0, because Tight is an answer and not an error. Input that cannot be read exits with code 2 and prints `{"error": "..."}`.

### In scripts, launchers and ledgers

For a Raycast or Alfred script, [jq](https://jqlang.org) picks out one field:

```sh
breathing-room --cash 2400 --bills 1450,60,48 --days 11 --can-i-afford 150 --json | jq -r .after.state
# roomy
```

Take today's cash from hledger. `-e tomorrow` leaves out future-dated entries, and today's still count:

```sh
breathing-room --bills 1450,60,48 --days 11 --can-i-afford 150 --json \
  --cash "$(hledger balance assets:checking -N -e tomorrow --format '%(total)' | tr -d '$ ')"
```

Or from Beancount, where `date <= today()` does the same:

```sh
breathing-room --bills 1450,60,48 --days 11 --can-i-afford 150 --json \
  --cash "$(bean-query -q -f csv main.beancount "SELECT sum(number) WHERE account = 'Assets:Checking' AND date <= today()" | tail -1 | tr -d '\r')"
```

Both expect an account that holds one currency.

## TypeScript

```sh
npm install --allow-remote=all https://github.com/scales-baby/breathing-room-calc/releases/download/v1.2.0/breathing-room-calc-1.2.0.tgz
```

On npm 12, also add `allow-remote=root` to the `.npmrc` in your project. Without it, later runs of `npm install` and `npm ci` stop with `EALLOWREMOTE`.

```ts
import { calculateBreathingRoom, canIAfford, formatMoney } from "@scales-baby/breathing-room-calc";

const month = {
  cashCents: 240_000,
  bills: [{ name: "Rent", amountCents: 145_000 }, 6_000, 4_800],
  daysUntilPayday: 11,
  dailyFloorCents: 2_000, // optional
};

const room = calculateBreathingRoom(month);
room.state; // "roomy"
room.freeToSpendCents; // 84200
formatMoney(room.dailySafeCents, "SGD"); // "S$76.54"

const shoes = canIAfford(month, 70_000);
shoes.affordable; // true
shoes.after.state; // "snug"
shoes.after.dailySafeCents; // 1290
```

With a pay schedule, `planUntilPayday` finds the next payday and the bills due before it. Its result goes into either function as it is:

```ts
import { calculateBreathingRoom, paydaysBetween, planUntilPayday } from "@scales-baby/breathing-room-calc";

const plan = planUntilPayday({
  today: "2027-01-20",
  cashCents: 240_000,
  bills: [{ name: "Rent", amountCents: 145_000, dueDay: 1 }, { name: "Phone", amountCents: 6_000, dueDay: 20 }],
  cadence: "fortnightly",
  anchor: "2027-01-01",
});
plan.nextPayday; // "2027-01-29"
plan.daysUntilPayday; // 9
plan.laterBills; // [{ name: "Rent", amountCents: 145000, dueDate: "2027-02-01" }]
calculateBreathingRoom(plan).state; // "roomy"

paydaysBetween({ cadence: "fortnightly", anchor: "2027-01-01" }, "2027-01-01", "2027-01-31");
// ["2027-01-01", "2027-01-15", "2027-01-29"]
```

They are all pure functions, and they run in browsers too. Amounts that are not whole cents are refused, never rounded.

`parseMoney("1,450.50")` gives `145050`. It refuses text that could mean two amounts, such as `1.200`.

## What the tests hold it to

- Every cent of cash is either on a bill or free to spend.
- Every cent missing is on a bill or the overdraft.
- Another cent of cash never makes the answer worse.
- If you spend the daily amount every day, the bills are still covered on payday.
- Every cent of a price comes out of what is free or shows up as missing.
- A purchase never makes the answer better, and a dearer one is never better than a cheaper one.
- From payday to payday, every monthly bill in a year is counted exactly once.
- A clock change never moves a payday.

The money rules are checked on thousands of made-up households and purchases, and the arithmetic is checked against a second version written in BigInt. The paydays and due dates are checked day by day against a second calendar that shares no code with the first.

## From the makers of Hoard

[Hoard](https://hoard.scales.baby) is a calm budget app for iPhone with no account and no bank login. It shows your Spare Stash: what is left after bills, everyday spending and savings goals. [**Get Hoard on the App Store**](https://apps.apple.com/app/id6787685706?pt=127315375&ct=github-breathing-room&mt=8). It is free to download.

Roomy, Snug and Tight are here and on the website, and not in the App Store version today. The [browser version](https://hoard.scales.baby/#your-numbers) of this sum asks for your planned spending in place of days and a daily floor. The rule is the same.

More free tools in your browser: [Can I afford this?](https://hoard.scales.baby/can-i-afford-this), [Singapore rent vs salary](https://hoard.scales.baby/singapore-rent-vs-salary-calculator) and the [payday style quiz](https://hoard.scales.baby/payday-check).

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
