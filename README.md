# newbizok-calculators

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![No dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

The plain-JavaScript math behind the free calculators at
**[tools.newbizok.com/en](https://tools.newbizok.com/en/)** — mortgage payoff,
PMI removal, refinance, auto loan and debt payoff.

No frameworks, no build step, no dependencies. Every function takes plain
numbers and returns plain objects, so the same code runs in a browser page, a
Node script, a worker or a test file.

```bash
npm test          # node --test
```

## Why this exists

The calculators on the site are static HTML pages. All of the arithmetic lives
in small functions that are easy to read and easy to check, so we publish them
here: if the numbers on the site ever look wrong, this is the code to audit.
The site itself is explained in Korean at [newbizok.com](https://newbizok.com/).

## What is inside

| Module | Exports | Used by |
| --- | --- | --- |
| `amortization.js` | `monthlyPayment`, `amortize`, `payoffPlan`, `extraPaymentTable` | [Mortgage payoff calculator](https://tools.newbizok.com/en/mortgage-payoff-calculator/) |
| `pmi.js` | `conventionalPmiPlan`, `fhaMipPlan`, `scheduledBalance`, `paymentsToReachBalance`, `mipRate2023` | [PMI removal calculator](https://tools.newbizok.com/en/pmi-removal-calculator/) |
| `refinance.js` | `analyzeRefinance` | [Refinance calculator](https://tools.newbizok.com/en/refinance-calculator/) |
| `autoLoan.js` | `amountFinanced`, `analyzeAutoLoan` | [Auto loan calculator](https://tools.newbizok.com/en/auto-loan-calculator/) |
| `debtPayoff.js` | `simulateDebtPayoff`, `compareStrategies` | [Debt payoff calculator](https://tools.newbizok.com/en/debt-payoff-calculator/) |

## Quick start

```js
import { monthlyPayment, payoffPlan } from 'newbizok-calculators';

monthlyPayment(300000, 6.5, 360);
// 1896.2040704788958

const plan = payoffPlan({
  principal: 300000,
  annualRatePercent: 6.5,
  months: 360,
  extraMonthly: 200,
});

plan.monthsSaved;    // 83  — pays off 6 years 11 months sooner
plan.interestSaved;  // 103449 — dollars of interest not paid
```

Debt payoff, avalanche vs snowball:

```js
import { compareStrategies } from 'newbizok-calculators';

const debts = [
  { name: 'Credit card', balance: 6500,  apr: 22.9,  minimum: 195 },
  { name: 'Store card',  balance: 1200,  apr: 19.99, minimum: 40  },
  { name: 'Car loan',    balance: 14000, apr: 7.5,   minimum: 320 },
];

const { avalanche, snowball, minimum } = compareStrategies(debts, 800);

avalanche.months;        // 32
avalanche.totalInterest; // 3325.25
snowball.totalInterest;  // 3374.05
minimum.months;          // 54
minimum.totalInterest;   // 6811.63
```

## Rounding traps this library keeps visible

- **Interest is charged monthly, at APR / 12.** Dividing the yearly rate by 12
  and compounding monthly is what a servicer does; `APR / 100 / 12` on a
  6.5% loan is 0.00541666…, not 0.0065 / 12 rounded to 0.0054.
- **The payment is not rounded before the schedule runs.** Rounding each
  payment to the cent changes the final balance by a few dollars over 30 years,
  so `amortize` keeps full precision and only the display layer rounds.
- **A balance is retired at half a cent.** The loop stops at `balance <= 0.005`;
  otherwise floating-point dust keeps a loan alive for an extra month.
- **Extra principal is applied after the scheduled payment, in the same month.**
  Order matters at the boundary: the extra payment reduces the balance before
  the next month's interest is charged.
- **A 13th payment is not the same as 1/12 more each month.** `extraYearly` is
  applied in month 12, 24, 36…, which is the usual "one extra payment a year"
  arrangement.
- **Negative amortization is a failure, not a result.** If the payment cannot
  cover the month's interest, `amortize` returns `null` instead of a schedule
  that grows forever. The debt simulator instead reports `paidOff: false` after
  its 600-month cap.
- **Refinance break-even is measured on cumulative interest plus closing costs,
  not on the payment difference.** A longer term can lower the payment while
  raising lifetime cost; `lifetimeNetSavings` is negative in that case even
  though `monthlySavings` is positive.

## Mortgage insurance rules implemented

- **Conventional PMI** can be cancelled on the borrower's request when the
  balance reaches 80% of the original value, and terminates automatically at
  78% — or at the midpoint of the amortization period if that comes later
  (Homeowners Protection Act).
- **The appraisal path** follows Fannie Mae B-8.1-04: 80% LTV with substantial
  improvements at any time, 75% between 2 and 5 years, 80% after 5 years, and
  not before 2 years without improvements.
- **FHA MIP** for case numbers assigned on or after 2023-03-20: 11 years when
  the original LTV was at or below 90%, otherwise for the life of the loan.
  Annual rates follow Mortgagee Letter 2023-05, with the high-balance loan
  threshold at $726,200.

These are planning formulas. They are not financial advice, and a servicer's
Loan Estimate or amortization statement always wins.

## License

MIT — see [LICENSE](./LICENSE).

Maintained by **eunopapa** ([Newbizok](https://newbizok.com/)).
