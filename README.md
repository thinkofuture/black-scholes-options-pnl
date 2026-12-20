# Black-Scholes Options Pricing, Greeks & Multi-Leg P&L Reference

A concise, zero-dependency JavaScript reference implementation for European Black-Scholes-Merton option pricing, analytical Greeks, Implied Volatility solving (Newton-Raphson with Bisection fallback), multi-leg strategy payoffs, and fixed-risk position sizing.

> **Interactive visual workbench:** Explore live Black-Scholes P&L heatmaps across expiration dates, post-earnings IV crush sliders, and shareable parameterized trade URLs on **[PnLMath](https://pnlmath.com/)** — free, fast, and login-free.

---

## Core Black-Scholes-Merton Equations

For underlying spot $S$, strike $K$, time to expiration $T$ (in years), risk-free rate $r$, and implied volatility $\sigma$:

```text
d1 = (ln(S / K) + (r + 0.5 * sigma^2) * T) / (sigma * sqrt(T))
d2 = d1 - sigma * sqrt(T)

Call = S * N(d1) - K * exp(-r * T) * N(d2)
Put  = K * exp(-r * T) * N(-d2) - S * N(-d1)
```

### Greeks Scaling Conventions (`bsm.mjs`)

| Greek | Unit / Convention | Notes |
| :--- | :--- | :--- |
| **Delta ($\Delta$)** | Per `$1.00` move in underlying | Call $\in [0, 1]$; Put $\in [-1, 0]$ |
| **Gamma ($\Gamma$)** | Delta change per `$1.00` move | Identical for Call and Put at same $(K, T)$ |
| **Theta ($\Theta$)** | Per **calendar day** ($\div 365$) | Matches standard US retail options chains |
| **Vega ($\nu$)** | Per **+1% IV** move ($\div 100$) | Identical for Call and Put |
| **Rho ($\rho$)** | Per **+1% rate** move ($\div 100$) | Positive for Calls, negative for Puts |

Key edge cases handled cleanly:
- **Zero-volatility limit ($\sigma \to 0$):** Preserves exact European Put-Call Parity $C - P = S - K e^{-rT}$.
- **Expiration boundary ($T \to 0$):** Falls back deterministically to intrinsic payoff $\max(0, S-K)$ / $\max(0, K-S)$ without `NaN`.
- **Implied Volatility solver:** Runs fast Newton-Raphson first, then seamlessly switches to bracketed Bisection for deep ITM/OTM options where Vega approaches zero.

---

## Quick Start & Tests

Requires Node.js 18+ (zero npm dependencies):

```bash
node --test
```

```js
import {
  blackScholesGreeks,
  impliedVolatility,
  evaluateMultiLegPnl,
  calculatePositionSize,
} from './bsm.mjs';

// 30-day ATM Call on a $100 stock, 4.5% risk-free rate, 30% IV
const call = blackScholesGreeks('call', 100, 100, 30 / 365, 0.045, 0.30);
console.log(call);

// Recover Implied Volatility from market option price
const solvedIv = impliedVolatility('call', call.price, 100, 100, 30 / 365, 0.045);
console.log('Recovered IV:', (solvedIv * 100).toFixed(2) + '%');

// Bull Call Spread: Long $100 Call @ $4.50, Short $110 Call @ $1.50 (1 contract)
const spreadAt108 = evaluateMultiLegPnl({
  spot: 108,
  timeYears: 0,
  rate: 0.045,
  iv: 0.30,
  legs: [
    { type: 'call', side: 'long', strike: 100, entryPrice: 4.50, contracts: 1 },
    { type: 'call', side: 'short', strike: 110, entryPrice: 1.50, contracts: 1 },
  ],
});
console.log('Bull Call Spread P&L @ $108 at expiry:', spreadAt108.totalPnl); // +$500

// Fixed 1.5% risk position sizing on a $25,000 account
console.log(calculatePositionSize({
  accountSize: 25000,
  riskPct: 1.5,
  entryPrice: 50,
  stopLossPrice: 47.5,
}));
// { maxRiskDollars: 375, riskPerShare: 2.5, shares: 150, positionNotional: 7500 }
```

---

## Interactive Calculators Powered by This Reference

- **Options Profit & Black-Scholes Heatmap Workbench:** https://pnlmath.com/
- **Covered Call Calculator:** https://pnlmath.com/covered-call-calculator
- **Cash-Secured Put Calculator:** https://pnlmath.com/cash-secured-put-calculator
- **Bull Call Spread Calculator:** https://pnlmath.com/bull-call-spread-calculator
- **Iron Condor Calculator:** https://pnlmath.com/iron-condor-calculator
- **Position Size & Risk-Reward Calculator:** https://pnlmath.com/position-size-calculator
- **Pricing Methodology & Assumptions:** https://pnlmath.com/methodology

## License

MITNC-1.0
