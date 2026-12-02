import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blackScholesPrice,
  blackScholesGreeks,
  impliedVolatility,
  evaluateMultiLegPnl,
  calculatePositionSize,
} from './bsm.mjs';

test('Put-Call Parity holds across positive and zero volatility', () => {
  const S = 150;
  const K = 145;
  const T = 45 / 365;
  const r = 0.045;

  for (const sigma of [0.32, 0]) {
    const c = blackScholesPrice('call', S, K, T, r, sigma);
    const p = blackScholesPrice('put', S, K, T, r, sigma);
    const rhs = S - K * Math.exp(-r * T);
    assert.ok(Math.abs((c - p) - rhs) < 1e-6, `Parity failed at sigma=${sigma}`);
  }
});

test('Greeks satisfy sign conventions and Call/Put Gamma & Vega equality', () => {
  const call = blackScholesGreeks('call', 100, 100, 30 / 365, 0.045, 0.30);
  const put = blackScholesGreeks('put', 100, 100, 30 / 365, 0.045, 0.30);

  assert.ok(call.delta > 0.5 && call.delta < 0.6);
  assert.ok(Math.abs((call.delta - put.delta) - 1) < 1e-6);
  assert.ok(Math.abs(call.gamma - put.gamma) < 1e-9);
  assert.ok(Math.abs(call.vega - put.vega) < 1e-9);
  assert.ok(call.theta < 0);
  assert.ok(call.rho > 0 && put.rho < 0);
});

test('Implied volatility solver recovers input IV for both ATM and deep OTM options', () => {
  for (const [type, S, K, T, r, iv] of [
    ['call', 100, 100, 30 / 365, 0.045, 0.28],
    ['put', 100, 80, 90 / 365, 0.045, 0.42],
    ['call', 420, 480, 14 / 365, 0.05, 0.65],
  ]) {
    const px = blackScholesPrice(type, S, K, T, r, iv);
    const solved = impliedVolatility(type, px, S, K, T, r);
    assert.ok(solved !== null && Math.abs(solved - iv) < 1e-5, `Failed IV recovery for ${type} K=${K}`);
  }
});

test('Multi-leg P&L matches Bull Call Spread and Covered Call expiry payoffs', () => {
  // Bull Call Spread: Long 100C @ 4.50, Short 110C @ 1.50 -> Net debit $3.00 ($300)
  const at108 = evaluateMultiLegPnl({
    spot: 108,
    timeYears: 0,
    legs: [
      { type: 'call', side: 'long', strike: 100, entryPrice: 4.5, contracts: 1 },
      { type: 'call', side: 'short', strike: 110, entryPrice: 1.5, contracts: 1 },
    ],
  });
  assert.equal(at108.totalPnl, 500);

  // Covered Call: Long 100 shares @ $100, Short 105C @ $2.00 -> Max profit capped at $700
  const ccCalledAway = evaluateMultiLegPnl({
    spot: 120,
    timeYears: 0,
    stockShares: 100,
    stockEntryPrice: 100,
    legs: [{ type: 'call', side: 'short', strike: 105, entryPrice: 2.0, contracts: 1 }],
  });
  assert.equal(ccCalledAway.totalPnl, 700);
});

test('Position sizing computes exact share count and respects buying power cap', () => {
  assert.deepEqual(
    calculatePositionSize({ accountSize: 25000, riskPct: 1.5, entryPrice: 50, stopLossPrice: 47.5 }),
    { maxRiskDollars: 375, riskPerShare: 2.5, shares: 150, positionNotional: 7500 },
  );
  // Tight stop capped by cash buying power
  const capped = calculatePositionSize({ accountSize: 10000, riskPct: 2, entryPrice: 100, stopLossPrice: 99.5 });
  assert.equal(capped.shares, 100);
});
