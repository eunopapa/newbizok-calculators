/**
 * Mortgage insurance math.
 *
 * Conventional PMI can be cancelled on request at 80% loan-to-value and ends
 * automatically at 78% (Homeowners Protection Act). An appraisal can remove it
 * earlier under Fannie Mae's rules (B-8.1-04). FHA MIP follows different rules
 * depending on the case number and the original LTV.
 *
 * Dates are plain `{ year, month }` objects so this stays free of time zones.
 */

import { monthlyPayment } from './amortization.js';

const EPS = 1e-6;

/** Balance after `k` scheduled payments (0 <= k <= months). */
export function scheduledBalance(principal, annualRatePercent, months, k) {
  if (k <= 0) return principal;
  if (k >= months) return 0;
  const r = annualRatePercent / 100 / 12;
  if (!r) return principal * (1 - k / months);
  const factor = Math.pow(1 + r, k);
  return principal * factor - monthlyPayment(principal, annualRatePercent, months) * ((factor - 1) / r);
}

/** Number of scheduled payments until the balance is at or below `target`. */
export function paymentsToReachBalance(principal, annualRatePercent, months, target) {
  if (principal <= target + EPS) return 0;
  for (let k = 1; k <= months; k += 1) {
    if (scheduledBalance(principal, annualRatePercent, months, k) <= target + EPS) return k;
  }
  return months;
}

/** Add `k` months to a {year, month} date. */
export function addMonths(date, k) {
  const zero = date.year * 12 + (date.month - 1) + k;
  return { year: Math.floor(zero / 12), month: (zero % 12 + 12) % 12 + 1 };
}

/** Whole months from `a` to `b` (positive when b is later). */
export function monthsBetween(a, b) {
  return (b.year - a.year) * 12 + (b.month - a.month);
}

/**
 * Paying an extra `extra` each month plus a one-off `lump` now: how many
 * payments until the balance is at or below `target`.
 */
function simulateToTarget(balance, annualRatePercent, payment, extra, lump, target, maxMonths) {
  let b = balance - (lump || 0);
  if (b <= target + EPS) return { payments: 0, balance: Math.max(b, 0) };
  const r = annualRatePercent / 100 / 12;
  for (let k = 1; k <= maxMonths; k += 1) {
    const interest = b * r;
    const principal = payment - interest + extra;
    if (principal <= 0) return { payments: Infinity, balance: b };
    b -= principal;
    if (b <= target + EPS) return { payments: k, balance: Math.max(b, 0) };
  }
  return { payments: Infinity, balance: b };
}

/** FHA annual MIP rate (Mortgagee Letter 2023-05, case numbers on/after 2023-03-20). */
export function mipRate2023(loanAmount, originalLtv, termYears) {
  const jumbo = loanAmount > 726200;
  if (termYears > 15) {
    if (originalLtv <= 0.9) return jumbo ? 0.007 : 0.005;
    if (originalLtv <= 0.95) return jumbo ? 0.007 : 0.005;
    return jumbo ? 0.0075 : 0.0055;
  }
  if (!jumbo) return originalLtv <= 0.9 ? 0.0015 : 0.004;
  if (originalLtv <= 0.78) return 0.0015;
  if (originalLtv <= 0.9) return 0.004;
  return 0.0065;
}

/**
 * Conventional PMI timeline.
 *
 * @param {object} input
 * @param {number} input.loanAmount        Original loan amount.
 * @param {number} input.homeValue         Original purchase price / appraised value.
 * @param {number} input.ratePercent       Note rate.
 * @param {number} input.termYears         Original term in years.
 * @param {{year:number,month:number}} input.start  First payment month.
 * @param {{year:number,month:number}} input.today  Month the plan is calculated in.
 * @param {number} [input.currentBalance]  Balance from the servicer's statement, if known.
 * @param {number} [input.currentValue]    Today's value, for the appraisal path.
 * @param {number} [input.extraMonthly]    Extra principal per month.
 * @param {number} [input.lumpSum]         One-off principal paid now.
 * @param {boolean} [input.improved]       Substantial improvements made (appraisal at 80% any time).
 */
export function conventionalPmiPlan(input) {
  const {
    loanAmount,
    homeValue,
    ratePercent,
    termYears,
    start,
    today,
    currentBalance,
    currentValue = 0,
    extraMonthly = 0,
    lumpSum = 0,
    improved = false,
  } = input;

  const months = Math.round(termYears * 12);
  const r = ratePercent / 100 / 12;
  const payment = monthlyPayment(loanAmount, ratePercent, months);
  const monthsPaid = Math.min(months, Math.max(0, monthsBetween(start, today)));
  const scheduledNow = scheduledBalance(loanAmount, ratePercent, months, monthsPaid);
  const balanceNow = currentBalance != null ? currentBalance : scheduledNow;

  const target80 = 0.8 * homeValue;
  const target78 = 0.78 * homeValue;
  const k80 = paymentsToReachBalance(loanAmount, ratePercent, months, target80);
  const k78 = paymentsToReachBalance(loanAmount, ratePercent, months, target78);

  const scheduled80Date = k80 ? addMonths(start, k80 - 1) : null;
  const automatic78Date = k78 ? addMonths(start, k78 - 1) : null;

  // Automatic termination is the later of the 78% date and the midpoint of the term.
  const midwayDate = addMonths(start, Math.floor(months / 2));
  const automaticDate =
    automatic78Date && monthsBetween(automatic78Date, midwayDate) > 0 ? automatic78Date : midwayDate;
  const automaticReason = automaticDate === automatic78Date ? '78-percent' : 'midpoint';

  // Request path: scheduled date, or sooner if extra payments get there first.
  const sim = simulateToTarget(balanceNow, ratePercent, payment, extraMonthly, lumpSum, target80, months + 600);
  const actualDate = sim.payments === Infinity ? null : addMonths(today, Math.max(0, sim.payments - 1));

  let requestDate;
  if (balanceNow <= target80 + EPS) {
    requestDate = { ...today };
  } else {
    requestDate = actualDate;
    if (scheduled80Date && (!requestDate || monthsBetween(scheduled80Date, requestDate) > 0) && monthsBetween(today, scheduled80Date) >= 0) {
      requestDate = scheduled80Date;
    }
    if (!requestDate) requestDate = scheduled80Date;
  }

  const baseline = simulateToTarget(balanceNow, ratePercent, payment, 0, 0, target80, months + 600);
  let baselineDate = balanceNow <= target80 + EPS
    ? { ...today }
    : baseline.payments === Infinity ? scheduled80Date : addMonths(today, Math.max(0, baseline.payments - 1));
  if (scheduled80Date && baselineDate && monthsBetween(scheduled80Date, baselineDate) > 0 && monthsBetween(today, scheduled80Date) >= 0) {
    baselineDate = scheduled80Date;
  }

  const lumpToReach80 = Math.max(0, balanceNow - target80);

  // Appraisal path (Fannie Mae B-8.1-04).
  let appraisal = null;
  if (currentValue > 0) {
    const season = monthsBetween(start, today) + 1;
    let threshold;
    let reason;
    if (improved) {
      threshold = 0.8;
      reason = 'improvements';
    } else if (season < 24) {
      threshold = 0.75;
      reason = 'too-soon';
    } else if (season <= 60) {
      threshold = 0.75;
      reason = 'two-to-five-years';
    } else {
      threshold = 0.8;
      reason = 'over-five-years';
    }
    const currentLtv = balanceNow / currentValue;
    appraisal = {
      threshold,
      reason,
      season,
      currentLtv,
      eligible: currentLtv <= threshold + 1e-9 && reason !== 'too-soon',
      valueNeeded: balanceNow / threshold,
      paydown: Math.max(0, balanceNow - threshold * currentValue),
      eligibleDate: reason === 'too-soon' ? addMonths(start, 23) : null,
    };
  }

  return {
    months,
    payment,
    monthsPaid,
    scheduledBalanceNow: scheduledNow,
    currentBalance: balanceNow,
    currentLtv: balanceNow / homeValue,
    requestDate,
    scheduledRequestDate: scheduled80Date,
    baselineRequestDate: baselineDate,
    automatic78Date,
    automaticDate,
    automaticReason,
    monthsToRequest: requestDate ? Math.max(0, monthsBetween(today, requestDate)) : null,
    monthsToAutomatic: Math.max(0, monthsBetween(today, automaticDate)),
    lumpToReach80,
    appraisal,
  };
}

/**
 * FHA MIP timeline.
 *
 * @param {object} input
 * @param {number} input.loanAmount
 * @param {number} input.homeValue
 * @param {number} input.ratePercent
 * @param {number} input.termYears
 * @param {{year:number,month:number}} input.start
 * @param {{year:number,month:number}} input.today
 * @param {boolean} [input.caseAfter2023]  FHA case number assigned on/after 2023-03-20.
 * @param {number} [input.monthlyMip]      MIP from the statement (lets us infer the rate).
 * @param {number} [input.currentBalance]
 * @param {number} [input.currentValue]
 */
export function fhaMipPlan(input) {
  const {
    loanAmount,
    homeValue,
    ratePercent,
    termYears,
    start,
    today,
    caseAfter2023 = true,
    monthlyMip = 0,
    currentBalance,
    currentValue = 0,
  } = input;

  const months = Math.round(termYears * 12);
  const r = ratePercent / 100 / 12;
  const payment = monthlyPayment(loanAmount, ratePercent, months);
  const monthsPaid = Math.min(months, Math.max(0, monthsBetween(start, today)));
  const scheduledNow = scheduledBalance(loanAmount, ratePercent, months, monthsPaid);
  const balanceNow = currentBalance != null ? currentBalance : scheduledNow;
  const originalLtv = loanAmount / homeValue;

  let endPayment;
  let rule;
  if (caseAfter2023) {
    if (originalLtv <= 0.9 + 1e-9) {
      endPayment = Math.min(months, 132);
      rule = 'eleven-years';
    } else {
      endPayment = months;
      rule = 'life-of-loan';
    }
  } else {
    const k78 = paymentsToReachBalance(loanAmount, ratePercent, months, 0.78 * homeValue);
    if (termYears > 15) {
      endPayment = Math.max(k78, 60);
      rule = 'pre-2023-long-term';
    } else if (originalLtv <= 0.78 + 1e-9) {
      endPayment = 0;
      rule = 'none';
    } else {
      endPayment = k78;
      rule = 'pre-2023';
    }
    endPayment = Math.min(endPayment, months);
  }

  let rate = null;
  let rateSource = null;
  if (monthlyMip > 0 && balanceNow > 0) {
    rate = (monthlyMip * 12) / balanceNow;
    rateSource = 'statement';
  } else if (monthsBetween({ year: 2023, month: 5 }, start) >= 0) {
    rate = mipRate2023(loanAmount, originalLtv, termYears);
    rateSource = 'table-2023-05';
  }

  let remaining = null;
  let monthly = null;
  if (rate != null) {
    monthly = (balanceNow * rate) / 12;
    remaining = 0;
    for (let k = monthsPaid + 1; k <= endPayment; k += 1) {
      remaining += (scheduledBalance(loanAmount, ratePercent, months, k - 1) * rate) / 12;
    }
  }

  const refinance = currentValue > 0
    ? {
      currentLtv: balanceNow / currentValue,
      eligible: balanceNow / currentValue <= 0.8 + 1e-9,
      valueNeeded: balanceNow / 0.8,
      paydown: Math.max(0, balanceNow - 0.8 * currentValue),
    }
    : null;

  return {
    months,
    payment,
    monthsPaid,
    balanceNow,
    originalLtv,
    rule,
    endPayment,
    lastMipDate: endPayment ? addMonths(start, endPayment - 1) : null,
    freeFromDate: endPayment ? addMonths(start, endPayment) : { ...start },
    monthsLeft: Math.max(0, endPayment - monthsPaid),
    rate,
    rateSource,
    monthlyMip: monthly,
    remainingMip: remaining,
    refinance,
  };
}
