/**
 * Refinance analysis: does a new rate/term pay for its closing costs, and when?
 *
 * The break-even month is computed on cumulative interest + costs rather than
 * on the payment difference alone, because a longer term can lower the payment
 * while raising lifetime interest.
 */

import { monthlyPayment } from './amortization.js';

/** Cumulative interest paid after `m` payments of a fully amortizing loan. */
function cumulativeInterest(principal, annualRatePercent, months) {
  const r = annualRatePercent / 100 / 12;
  const pay = monthlyPayment(principal, annualRatePercent, months);
  let balance = principal;
  let total = 0;
  const series = [0];
  for (let i = 1; i <= months; i += 1) {
    const interest = balance * r;
    total += interest;
    balance -= Math.min(pay - interest, balance);
    series.push(total);
  }
  return { payment: pay, series, total };
}

/**
 * @param {object} input
 * @param {number} input.balance          Current loan balance.
 * @param {number} input.currentRate      Current APR (%).
 * @param {number} input.currentMonths    Months left on the current loan.
 * @param {number} input.newRate          New APR (%).
 * @param {number} input.newMonths        Term of the new loan in months.
 * @param {number} [input.closingCosts]   Closing costs paid up front.
 * @param {boolean} [input.rollCostsIn]   Add closing costs to the new balance instead.
 * @param {number} [input.cashOut]        Extra cash taken out (added to the new balance).
 */
export function analyzeRefinance(input) {
  const {
    balance,
    currentRate,
    currentMonths,
    newRate,
    newMonths,
    closingCosts = 0,
    rollCostsIn = false,
    cashOut = 0,
  } = input;

  const newPrincipal = balance + cashOut + (rollCostsIn ? closingCosts : 0);
  const current = cumulativeInterest(balance, currentRate, currentMonths);
  const next = cumulativeInterest(newPrincipal, newRate, newMonths);
  const horizon = Math.max(currentMonths, newMonths);

  // Cost of each path after m months, including the up-front closing costs.
  const costCurrent = (m) => current.series[Math.min(m, currentMonths)];
  const costNext = (m) => next.series[Math.min(m, newMonths)] + closingCosts;

  const monthlySavings = current.payment - next.payment;
  const simpleBreakEven =
    monthlySavings > 0 ? (closingCosts > 0 ? Math.ceil(closingCosts / monthlySavings) : 0) : null;

  let breakEvenMonth = null;
  for (let m = 0; m <= horizon; m += 1) {
    if (costCurrent(m) >= costNext(m) && (m > 0 || closingCosts === 0)) {
      breakEvenMonth = m;
      break;
    }
  }
  if (breakEvenMonth === 0 && costCurrent(0) < costNext(0)) breakEvenMonth = null;

  return {
    newPrincipal,
    currentPayment: current.payment,
    newPayment: next.payment,
    monthlySavings,
    currentTotalInterest: current.total,
    newTotalInterest: next.total,
    lifetimeNetSavings: current.total - next.total - closingCosts,
    simpleBreakEven,
    breakEvenMonth,
    netAfter: (months) => costCurrent(months) - costNext(months),
  };
}
