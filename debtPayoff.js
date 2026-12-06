/**
 * Debt payoff simulation: minimum payments first, then the extra budget
 * follows one strategy order and rolls over as each debt is cleared.
 *
 * Strategies
 * - avalanche: highest APR first (cheapest in interest)
 * - snowball:  smallest balance first (fastest first win)
 * - minimum:   minimums only, no extra payment
 */

const EPS = 0.005;
const MAX_MONTHS = 600; // 50 years

/**
 * @param {Array<{name?:string,balance:number,apr:number,minimum:number}>} debts
 * @param {number} monthlyBudget  Total you can pay across all debts each month.
 * @param {'avalanche'|'snowball'|'minimum'} [strategy]
 */
export function simulateDebtPayoff(debts, monthlyBudget, strategy = 'avalanche') {
  const items = debts
    .filter((d) => d.balance > 0)
    .map((d, i) => ({
      name: d.name || `Debt ${i + 1}`,
      balance: d.balance,
      apr: d.apr || 0,
      minimum: d.minimum || 0,
      remaining: d.balance,
      cleared: false,
    }));

  const minimumTotal = items.reduce((sum, d) => sum + d.minimum, 0);
  const budget = strategy === 'minimum' ? minimumTotal : Math.max(monthlyBudget, minimumTotal);

  const order = items.map((_, i) => i);
  if (strategy === 'avalanche') {
    order.sort((i, j) => items[j].apr - items[i].apr || items[i].balance - items[j].balance);
  } else if (strategy === 'snowball') {
    order.sort((i, j) => items[i].balance - items[j].balance || items[j].apr - items[i].apr);
  }

  let month = 0;
  let totalInterest = 0;
  const rows = [];
  const payoffOrder = [];
  const series = [items.reduce((sum, d) => sum + d.remaining, 0)];
  const open = () => items.some((d) => d.remaining > EPS);

  while (open() && month < MAX_MONTHS) {
    month += 1;
    let monthInterest = 0;
    let paid = 0;

    // 1. Interest is charged on the opening balance of the month.
    for (const d of items) {
      if (d.remaining > EPS) {
        const interest = (d.remaining * d.apr) / 1200;
        d.remaining += interest;
        monthInterest += interest;
      }
    }

    // 2. Minimums on every open debt.
    let pool = budget;
    for (const d of items) {
      if (d.remaining > EPS) {
        const pay = Math.min(d.minimum, d.remaining);
        d.remaining -= pay;
        pool -= pay;
        paid += pay;
      }
    }

    // 3. Everything left goes to the strategy's target debt, rolling over.
    if (strategy !== 'minimum') {
      for (const i of order) {
        if (pool <= 0) break;
        const d = items[i];
        if (d.remaining > EPS) {
          const pay = Math.min(pool, d.remaining);
          d.remaining -= pay;
          pool -= pay;
          paid += pay;
        }
      }
    }

    // 4. Record debts that reached zero this month.
    const cleared = [];
    for (const d of items) {
      if (d.remaining <= EPS && !d.cleared) {
        d.cleared = true;
        d.remaining = 0;
        cleared.push(d.name);
        payoffOrder.push({ name: d.name, month });
      }
    }

    totalInterest += monthInterest;
    const balance = items.reduce((sum, d) => sum + d.remaining, 0);
    series.push(balance);
    rows.push({ month, paid, interest: monthInterest, principal: paid - monthInterest, balance, cleared });
  }

  return {
    months: month,
    totalInterest,
    monthlyBudget: budget,
    minimumTotal,
    extra: Math.max(0, budget - minimumTotal),
    paidOff: !open(),
    payoffOrder,
    series,
    rows,
  };
}

/** Run all three strategies so a UI can compare them side by side. */
export function compareStrategies(debts, monthlyBudget) {
  return {
    avalanche: simulateDebtPayoff(debts, monthlyBudget, 'avalanche'),
    snowball: simulateDebtPayoff(debts, monthlyBudget, 'snowball'),
    minimum: simulateDebtPayoff(debts, monthlyBudget, 'minimum'),
  };
}
