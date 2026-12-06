/**
 * newbizok-calculators
 * The dependency-free math behind https://tools.newbizok.com/en/
 *
 * MIT licensed. See README.md for worked examples.
 */

export {
  monthlyPayment,
  amortize,
  payoffPlan,
  extraPaymentTable,
} from './amortization.js';

export { analyzeRefinance } from './refinance.js';

export { amountFinanced, analyzeAutoLoan } from './autoLoan.js';

export { simulateDebtPayoff, compareStrategies } from './debtPayoff.js';

export {
  scheduledBalance,
  paymentsToReachBalance,
  addMonths,
  monthsBetween,
  mipRate2023,
  conventionalPmiPlan,
  fhaMipPlan,
} from './pmi.js';
