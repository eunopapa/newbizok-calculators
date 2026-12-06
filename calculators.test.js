import test from 'node:test';
import assert from 'node:assert/strict';

import {
  monthlyPayment,
  amortize,
  payoffPlan,
  analyzeRefinance,
  amountFinanced,
  analyzeAutoLoan,
  simulateDebtPayoff,
  compareStrategies,
  scheduledBalance,
  paymentsToReachBalance,
  addMonths,
  monthsBetween,
  mipRate2023,
  conventionalPmiPlan,
  fhaMipPlan,
} from './index.js';

const near = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${expected} ± ${tolerance}, got ${actual}`);

test('monthlyPayment matches the standard annuity formula', () => {
  near(monthlyPayment(300000, 6.5, 360), 1896.2, 0.05);
  near(monthlyPayment(250000, 5.25, 180), 2009.69, 0.05);
  near(monthlyPayment(30000, 0, 60), 500, 1e-9);
});

test('amortize returns the monthly payment as the first interest + principal', () => {
  const result = amortize({ principal: 300000, annualRatePercent: 6.5, months: 360 });
  near(result.payment, 1896.2, 0.05);
  near(result.rows[0].interest, 1625, 0.01); // 300,000 × 6.5% / 12
  near(result.rows[0].principal, 271.2, 0.1);
  assert.equal(result.months, 360);
  near(result.totalInterest, 382633, 200);
  near(result.rows.at(-1).balance, 0, 0.01);
});

test('extra payments shorten the loan and cut interest', () => {
  const plan = payoffPlan({
    principal: 300000,
    annualRatePercent: 6.5,
    months: 360,
    extraMonthly: 200,
  });
  assert.ok(plan.monthsSaved > 60);
  assert.ok(plan.interestSaved > 70000);
  assert.ok(plan.plan.months < plan.base.months);
});

test('amortize returns null when the payment cannot cover interest', () => {
  const result = amortize({
    principal: 100000,
    annualRatePercent: 24,
    months: 360,
    payment: 500, // interest alone is 2,000
  });
  assert.equal(result, null);
});

test('refinance break-even accounts for closing costs', () => {
  const result = analyzeRefinance({
    balance: 300000,
    currentRate: 7.5,
    currentMonths: 300,
    newRate: 6,
    newMonths: 360,
    closingCosts: 6000,
  });
  assert.ok(result.monthlySavings > 0);
  assert.ok(result.lifetimeNetSavings > 0);
  assert.ok(result.breakEvenMonth > 0);
  assert.ok(result.simpleBreakEven > 0);
});

test('refinancing to a longer term can lower the payment but raise total cost', () => {
  const result = analyzeRefinance({
    balance: 200000,
    currentRate: 6,
    currentMonths: 180,
    newRate: 6.5,
    newMonths: 360,
    closingCosts: 4000,
  });
  assert.ok(result.monthlySavings > 0);
  assert.ok(result.lifetimeNetSavings < 0);
});

test('auto loan: tax on price minus trade-in, fees and negative equity', () => {
  const deal = amountFinanced({
    price: 32000,
    downPayment: 5000,
    tradeIn: 9000,
    amountOwedOnTrade: 11000,
    salesTaxPercent: 6.25,
    fees: 450,
  });
  near(deal.salesTax, 1437.5, 0.01); // (32,000 − 9,000) × 6.25%
  near(deal.negativeEquity, 2000, 0.01);
  near(deal.financed, 30887.5, 0.01); // 32,000 + 1,437.50 + 450 − 5,000 + 2,000 of negative equity
});

test('auto loan payment and extra-payment savings', () => {
  const quote = analyzeAutoLoan({
    price: 32000,
    downPayment: 5000,
    tradeIn: 0,
    salesTaxPercent: 6.25,
    fees: 450,
    annualRatePercent: 7.9,
    months: 60,
    extraMonthly: 100,
  });
  near(quote.payment, 595.73, 1);
  assert.ok(quote.payoffMonths < 60);
  assert.ok(quote.interestSavedByExtra > 0);
});

test('debt payoff: avalanche beats snowball on interest, both beat minimums', () => {
  const debts = [
    { name: 'Credit card', balance: 6500, apr: 22.9, minimum: 195 },
    { name: 'Store card', balance: 1200, apr: 19.99, minimum: 40 },
    { name: 'Car loan', balance: 14000, apr: 7.5, minimum: 320 },
  ];
  const all = compareStrategies(debts, 800);
  near(all.avalanche.totalInterest, 3325.25, 2);
  near(all.snowball.totalInterest, 3374.05, 2);
  near(all.minimum.totalInterest, 6811.63, 2);
  assert.equal(all.avalanche.months, 32);
  assert.equal(all.minimum.months, 54);
  assert.equal(all.avalanche.payoffOrder[0].name, 'Credit card');
  assert.equal(all.snowball.payoffOrder[0].name, 'Store card');
  assert.ok(all.avalanche.totalInterest <= all.snowball.totalInterest);
});

test('debt payoff reports when the budget cannot clear the debt', () => {
  const result = simulateDebtPayoff(
    [{ name: 'Card', balance: 10000, apr: 30, minimum: 100 }],
    200,
    'minimum',
  );
  assert.equal(result.paidOff, false);
  assert.equal(result.months, 600);
});

test('scheduledBalance goes from principal to zero', () => {
  near(scheduledBalance(300000, 6.5, 360, 0), 300000, 1e-9);
  near(scheduledBalance(300000, 6.5, 360, 360), 0, 1e-9);
  const after12 = scheduledBalance(300000, 6.5, 360, 12);
  near(after12, 296646.82, 1); // 12 payments of $1,896.20 retire ≈ $3,353 of principal
});

test('date helpers cross year boundaries in both directions', () => {
  assert.deepEqual(addMonths({ year: 2024, month: 11 }, 3), { year: 2025, month: 2 });
  assert.deepEqual(addMonths({ year: 2025, month: 2 }, -3), { year: 2024, month: 11 });
  assert.equal(monthsBetween({ year: 2024, month: 1 }, { year: 2025, month: 7 }), 18);
});

test('paymentsToReachBalance finds the 80% LTV month', () => {
  const k = paymentsToReachBalance(360000, 6, 360, 0.8 * 400000);
  assert.ok(k > 0 && k < 360);
  assert.ok(scheduledBalance(360000, 6, 360, k) <= 320000 + 0.01);
});

test('conventional PMI: request at 80%, automatic at 78% or the midpoint', () => {
  const plan = conventionalPmiPlan({
    loanAmount: 360000,
    homeValue: 400000,
    ratePercent: 6,
    termYears: 30,
    start: { year: 2024, month: 1 },
    today: { year: 2026, month: 12 },
  });
  assert.ok(plan.scheduledRequestDate);
  assert.ok(plan.automatic78Date);
  assert.ok(monthsBetween(plan.scheduledRequestDate, plan.automatic78Date) > 0);
  assert.ok(plan.monthsToAutomatic > 0);
  assert.equal(plan.automaticReason, '78-percent');
});

test('extra principal moves the 80% request date earlier', () => {
  const base = conventionalPmiPlan({
    loanAmount: 360000,
    homeValue: 400000,
    ratePercent: 6,
    termYears: 30,
    start: { year: 2024, month: 1 },
    today: { year: 2026, month: 12 },
  });
  const faster = conventionalPmiPlan({
    loanAmount: 360000,
    homeValue: 400000,
    ratePercent: 6,
    termYears: 30,
    start: { year: 2024, month: 1 },
    today: { year: 2026, month: 12 },
    extraMonthly: 500,
  });
  assert.ok(monthsBetween(faster.requestDate, base.requestDate) > 0);
});

test('appraisal path needs a 25% LTV cushion between years 2 and 5', () => {
  const plan = conventionalPmiPlan({
    loanAmount: 380000,
    homeValue: 400000,
    ratePercent: 6.5,
    termYears: 30,
    start: { year: 2023, month: 1 },
    today: { year: 2026, month: 12 },
    currentValue: 520000,
  });
  assert.ok(plan.appraisal);
  assert.equal(plan.appraisal.threshold, 0.75);
  assert.equal(plan.appraisal.eligible, true);
});

test('FHA MIP: 11 years at or below 90% LTV for post-2023 case numbers', () => {
  const plan = fhaMipPlan({
    loanAmount: 342000,
    homeValue: 360000, // 95% LTV
    ratePercent: 6.5,
    termYears: 30,
    start: { year: 2025, month: 1 },
    today: { year: 2026, month: 12 },
  });
  assert.equal(plan.rule, 'life-of-loan');

  const lower = fhaMipPlan({
    loanAmount: 320000,
    homeValue: 360000, // 88.9% LTV
    ratePercent: 6.5,
    termYears: 30,
    start: { year: 2025, month: 1 },
    today: { year: 2026, month: 12 },
  });
  assert.equal(lower.rule, 'eleven-years');
  assert.equal(lower.endPayment, 132);
  assert.ok(lower.remainingMip > 0);
});

test('mipRate2023 follows the published table', () => {
  near(mipRate2023(300000, 0.96, 30), 0.0055, 1e-9); // above 95% LTV
  near(mipRate2023(300000, 0.95, 30), 0.005, 1e-9);
  near(mipRate2023(300000, 0.9, 30), 0.005, 1e-9);
  near(mipRate2023(300000, 0.95, 15), 0.004, 1e-9);
});
