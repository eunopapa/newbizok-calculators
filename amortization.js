/**
 * Core amortization math shared by every calculator on tools.newbizok.com.
 *
 * Conventions
 * - Rates are yearly percentages (6.5 means 6.5% APR), charged monthly at APR / 12.
 * - Payments first cover that month's interest; the rest reduces principal.
 * - All amounts are plain numbers in the same currency as the inputs.
 */

const EPS = 0.005; // half a cent: below this a balance is considered paid off

/**
 * Fixed monthly payment for a fully amortizing loan.
 * Uses the standard annuity formula, with a linear split for 0% APR.
 */
export function monthlyPayment(principal, annualRatePercent, months) {
  if (!(months > 0)) return 0;
  const r = annualRatePercent / 100 / 12;
  if (!r) return principal / months;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

/**
 * Run a month-by-month amortization.
 *
 * @param {object} loan
 * @param {number} loan.principal        Starting balance.
 * @param {number} loan.annualRatePercent Yearly rate, e.g. 6.5.
 * @param {number} loan.months           Required term in months (used for the payment and as a loop bound).
 * @param {number} [loan.payment]        Override the calculated payment.
 * @param {number} [loan.extraMonthly]   Extra principal every month.
 * @param {number} [loan.extraYearly]    Extra principal every 12th month (a 13th payment).
 * @param {number} [loan.lumpSum]        One-off extra principal paid in `lumpMonth`.
 * @param {number} [loan.lumpMonth]      1-based month number for the lump sum.
 * @returns {null|{months:number,totalInterest:number,totalPrincipal:number,totalExtra:number,payment:number,rows:Array,byYear:Array}}
 *   null when the payment does not even cover the first month's interest.
 */
export function amortize(loan) {
  const {
    principal,
    annualRatePercent,
    months,
    extraMonthly = 0,
    extraYearly = 0,
    lumpSum = 0,
    lumpMonth = 1,
  } = loan;

  const term = Math.round(months);
  const r = annualRatePercent / 100 / 12;
  const payment = loan.payment != null ? loan.payment : monthlyPayment(principal, annualRatePercent, term);

  let balance = principal;
  let month = 0;
  let totalInterest = 0;
  let totalExtra = 0;
  const rows = [];
  const byYear = [];
  let year = { year: 1, principal: 0, interest: 0, extra: 0, balance: principal };

  const limit = term + 1200; // hard stop: 100 extra years

  while (balance > EPS && month < limit) {
    month += 1;
    const interest = balance * r;
    const principalPart = Math.min(payment - interest, balance);
    if (principalPart < 0) return null; // payment never retires the loan
    balance -= principalPart;

    let extra = 0;
    if (balance > 0) {
      extra = extraMonthly + (month % 12 === 0 ? extraYearly : 0) + (month === lumpMonth ? lumpSum : 0);
      extra = Math.min(extra, balance);
      balance -= extra;
    }

    totalInterest += interest;
    totalExtra += extra;
    year.principal += principalPart;
    year.interest += interest;
    year.extra += extra;
    year.balance = Math.max(balance, 0);

    rows.push({
      month,
      payment: principalPart + interest,
      interest,
      principal: principalPart,
      extra,
      balance: Math.max(balance, 0),
    });

    if (month % 12 === 0 || balance <= EPS) {
      byYear.push(year);
      year = { year: year.year + 1, principal: 0, interest: 0, extra: 0, balance: Math.max(balance, 0) };
    }
  }

  return {
    months: month,
    payment,
    totalInterest,
    totalPrincipal: principal,
    totalExtra,
    rows,
    byYear,
  };
}

/**
 * Compare a baseline loan with a set of extra payments.
 * This is what the mortgage payoff calculator shows: interest saved, months saved.
 */
export function payoffPlan(loan) {
  const base = amortize({ ...loan, extraMonthly: 0, extraYearly: 0, lumpSum: 0 });
  if (!base) return null;
  const plan = amortize(loan);
  if (!plan) return null;
  return {
    base,
    plan,
    interestSaved: base.totalInterest - plan.totalInterest,
    monthsSaved: base.months - plan.months,
    payoffMonth: plan.months,
  };
}

/**
 * Row of "what if I add $50 / $100 / $200" comparisons.
 */
export function extraPaymentTable(loan, amounts = [50, 100, 200, 300, 500, 1000]) {
  const base = amortize({ ...loan, extraMonthly: 0, extraYearly: 0, lumpSum: 0 });
  if (!base) return [];
  return amounts.map((amount) => {
    const alt = amortize({ ...loan, extraMonthly: amount });
    return {
      extra: amount,
      interestSaved: alt ? base.totalInterest - alt.totalInterest : null,
      monthsSaved: alt ? base.months - alt.months : null,
    };
  });
}
