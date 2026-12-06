/**
 * Auto loan math: sales tax, fees, down payment, trade-in equity and the
 * effect of an extra monthly principal payment.
 */

import { amortize, monthlyPayment } from './amortization.js';

/**
 * Turn a vehicle price into the amount actually financed.
 *
 * Sales tax is charged on the price minus trade-in when `taxTradeIn` is true
 * (the rule in most US states), otherwise on the full price.
 */
export function amountFinanced({
  price,
  downPayment = 0,
  tradeIn = 0,
  amountOwedOnTrade = 0,
  salesTaxPercent = 0,
  taxTradeIn = true,
  fees = 0,
}) {
  const taxable = taxTradeIn ? Math.max(price - tradeIn, 0) : price;
  const salesTax = (taxable * salesTaxPercent) / 100;
  const negativeEquity = Math.max(amountOwedOnTrade - tradeIn, 0);
  const netTrade = tradeIn - amountOwedOnTrade;
  const financed = Math.max(price + salesTax + fees - downPayment - netTrade, 0);

  return {
    taxable,
    salesTax,
    fees,
    downstream: downPayment + Math.max(netTrade, 0),
    negativeEquity,
    financed,
    leftOver: Math.max(downPayment + netTrade - (price + salesTax + fees), 0),
  };
}

/**
 * Full quote: monthly payment, total interest, payoff month and the savings
 * from an optional extra monthly principal payment.
 */
export function analyzeAutoLoan(input) {
  const deal = amountFinanced(input);
  const { months, annualRatePercent, extraMonthly = 0 } = input;
  const term = Math.round(months);

  if (deal.financed <= 0) {
    return { ...deal, payment: 0, totalInterest: 0, totalPaid: deal.downstream > 0 ? input.price + deal.salesTax + deal.fees : 0, payoffMonths: 0, interestSavedByExtra: 0, monthsSavedByExtra: 0 };
  }

  const payment = monthlyPayment(deal.financed, annualRatePercent, term);
  const base = amortize({ principal: deal.financed, annualRatePercent, months: term, payment });
  const plan = extraMonthly > 0
    ? amortize({ principal: deal.financed, annualRatePercent, months: term, payment, extraMonthly })
    : base;

  return {
    ...deal,
    payment,
    term,
    totalInterest: plan.totalInterest,
    totalPaid: deal.downstream + deal.financed + plan.totalInterest,
    payoffMonths: plan.months,
    interestSavedByExtra: base.totalInterest - plan.totalInterest,
    monthsSavedByExtra: base.months - plan.months,
  };
}
