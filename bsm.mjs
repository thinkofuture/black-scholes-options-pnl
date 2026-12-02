/**
 * Zero-dependency Black-Scholes-Merton pricing, Greeks, Implied Volatility solver,
 * multi-leg options P&L evaluator, and fixed-risk position sizing reference.
 * Reference implementation powering https://pnlmath.com/
 */

const SQRT_2PI = Math.sqrt(2 * Math.PI);
export const MIN_IV = 0.005;
export const MAX_IV = 5;

/** Standard normal PDF. */
export function normPdf(x) {
  return Math.exp(-0.5 * x * x) / SQRT_2PI;
}

/** Standard normal CDF (Abramowitz & Stegun 7.1.26, max abs error < 1.5e-7). */
export function normCdf(x) {
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.SQRT2;
  const t = 1.0 / (1.0 + 0.3275911 * absX);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1.0 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-absX * absX);
  return 0.5 * (1.0 + sign * erf);
}

/** Intrinsic value at expiration. */
export function intrinsicValue(type, S, K) {
  return type === 'call' ? Math.max(0, S - K) : Math.max(0, K - S);
}

/**
 * European Black-Scholes-Merton theoretical option price.
 * @param {'call' | 'put'} type
 * @param {number} S Underlying spot price
 * @param {number} K Strike price
 * @param {number} T Time to expiration in years
 * @param {number} r Risk-free rate (decimal, e.g. 0.045)
 * @param {number} sigma Implied volatility (decimal, e.g. 0.30)
 */
export function blackScholesPrice(type, S, K, T, r, sigma) {
  if (!Number.isFinite(S) || !Number.isFinite(K) || !Number.isFinite(T) || K <= 0) return 0;
  const spot = Math.max(0, S);
  const time = Math.max(0, T);
  const discount = Math.exp(-r * time);

  if (spot === 0) return type === 'call' ? 0 : K * discount;
  if (time <= 1e-9) return intrinsicValue(type, spot, K);
  if (!Number.isFinite(sigma) || sigma <= 1e-9) {
    const pvStrike = K * discount;
    return type === 'call' ? Math.max(0, spot - pvStrike) : Math.max(0, pvStrike - spot);
  }

  const sqrtT = Math.sqrt(time);
  const d1 = (Math.log(spot / K) + (r + 0.5 * sigma * sigma) * time) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;

  if (type === 'call') {
    return Math.max(0, spot * normCdf(d1) - K * discount * normCdf(d2));
  }
  return Math.max(0, K * discount * normCdf(-d2) - spot * normCdf(-d1));
}

/**
 * Full Black-Scholes-Merton price and analytical Greeks.
 * Theta is per calendar day (/365); Vega & Rho are per 1% move (/100).
 */
export function blackScholesGreeks(type, S, K, T, r, sigma) {
  if (!Number.isFinite(S) || !Number.isFinite(K) || !Number.isFinite(T) || K <= 0) {
    return { price: 0, delta: 0, gamma: 0, theta: 0, vega: 0, rho: 0 };
  }
  const spot = Math.max(0, S);
  const time = Math.max(0, T);
  const discount = Math.exp(-r * time);

  if (spot === 0) {
    if (type === 'call') return { price: 0, delta: 0, gamma: 0, theta: 0, vega: 0, rho: 0 };
    const pvStrike = K * discount;
    return {
      price: pvStrike,
      delta: -1,
      gamma: 0,
      theta: time > 1e-9 ? (r * pvStrike) / 365 : 0,
      vega: 0,
      rho: time > 1e-9 ? (-K * time * discount) / 100 : 0,
    };
  }

  if (time <= 1e-9) {
    const price = intrinsicValue(type, spot, K);
    const delta =
      type === 'call'
        ? spot > K ? 1 : spot === K ? 0.5 : 0
        : spot < K ? -1 : spot === K ? -0.5 : 0;
    return { price, delta, gamma: 0, theta: 0, vega: 0, rho: 0 };
  }

  if (!Number.isFinite(sigma) || sigma <= 1e-9) {
    const pvStrike = K * discount;
    const isItm = type === 'call' ? spot > pvStrike : spot < pvStrike;
    const isAtm = Math.abs(spot - pvStrike) <= 1e-9;
    const price = type === 'call' ? Math.max(0, spot - pvStrike) : Math.max(0, pvStrike - spot);
    const delta =
      type === 'call'
        ? isItm ? 1 : isAtm ? 0.5 : 0
        : isItm ? -1 : isAtm ? -0.5 : 0;
    const theta = isItm ? ((type === 'call' ? -1 : 1) * r * pvStrike) / 365 : 0;
    const rho = isItm ? ((type === 'call' ? 1 : -1) * K * time * discount) / 100 : 0;
    return { price, delta, gamma: 0, theta, vega: 0, rho };
  }

  const sqrtT = Math.sqrt(time);
  const d1 = (Math.log(spot / K) + (r + 0.5 * sigma * sigma) * time) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  const pdfD1 = normPdf(d1);

  const price =
    type === 'call'
      ? Math.max(0, spot * normCdf(d1) - K * discount * normCdf(d2))
      : Math.max(0, K * discount * normCdf(-d2) - spot * normCdf(-d1));

  const delta = type === 'call' ? normCdf(d1) : normCdf(d1) - 1;
  const gamma = pdfD1 / (spot * sigma * sqrtT);
  const vega = (spot * pdfD1 * sqrtT) / 100;

  const thetaTerm1 = -(spot * pdfD1 * sigma) / (2 * sqrtT);
  const thetaAnnual =
    type === 'call'
      ? thetaTerm1 - r * K * discount * normCdf(d2)
      : thetaTerm1 + r * K * discount * normCdf(-d2);

  const rho =
    type === 'call'
      ? (K * time * discount * normCdf(d2)) / 100
      : (-K * time * discount * normCdf(-d2)) / 100;

  return { price, delta, gamma, theta: thetaAnnual / 365, vega, rho };
}

/**
 * Solves implied volatility via Newton-Raphson with Bisection fallback.
 */
export function impliedVolatility(type, marketPrice, S, K, T, r) {
  if (
    !Number.isFinite(marketPrice) || !Number.isFinite(S) ||
    !Number.isFinite(K) || !Number.isFinite(T) ||
    marketPrice <= 0 || S <= 0 || K <= 0 || T <= 1e-6
  ) {
    return null;
  }

  const priceAt = (iv) => blackScholesPrice(type, S, K, T, r, iv);
  const lowPrice = priceAt(MIN_IV);
  const highPrice = priceAt(MAX_IV);
  const tolerance = Math.max(1e-7, 1e-7 * marketPrice);

  if (marketPrice < lowPrice - tolerance || marketPrice > highPrice + tolerance) return null;
  if (Math.abs(marketPrice - lowPrice) <= tolerance) return MIN_IV;
  if (Math.abs(marketPrice - highPrice) <= tolerance) return MAX_IV;

  let sigma = 0.35;
  for (let i = 0; i < 40; i += 1) {
    const g = blackScholesGreeks(type, S, K, T, r, sigma);
    const diff = g.price - marketPrice;
    if (Math.abs(diff) <= tolerance) return sigma;
    const rawVega = g.vega * 100;
    if (rawVega < 1e-7) break;
    const nextSigma = sigma - diff / rawVega;
    if (!Number.isFinite(nextSigma) || nextSigma < MIN_IV || nextSigma > MAX_IV) break;
    sigma = nextSigma;
  }

  let low = MIN_IV;
  let high = MAX_IV;
  for (let i = 0; i < 80; i += 1) {
    const mid = 0.5 * (low + high);
    const price = priceAt(mid);
    if (Math.abs(price - marketPrice) <= tolerance || high - low <= 1e-9) {
      return Math.abs(price - marketPrice) <= Math.max(1e-4, 1e-4 * marketPrice) ? mid : null;
    }
    if (price > marketPrice) high = mid;
    else low = mid;
  }

  const finalMid = 0.5 * (low + high);
  return Math.abs(priceAt(finalMid) - marketPrice) <= Math.max(1e-4, 1e-4 * marketPrice)
    ? finalMid
    : null;
}

/**
 * Evaluates total dollar P&L and net Greeks for a multi-leg options position
 * (plus optional underlying shares, e.g., Covered Call).
 */
export function evaluateMultiLegPnl({
  spot,
  timeYears,
  rate = 0.045,
  iv = 0.30,
  legs = [],
  stockShares = 0,
  stockEntryPrice = 0,
  multiplier = 100,
}) {
  let optionsPnl = 0;
  let netDelta = stockShares;
  let netGamma = 0;
  let netTheta = 0;
  let netVega = 0;

  for (const leg of legs) {
    const sign = leg.side === 'short' ? -1 : 1;
    const contracts = leg.contracts ?? 1;
    const legIv = leg.iv ?? iv;
    const g = blackScholesGreeks(leg.type, spot, leg.strike, timeYears, rate, legIv);
    const legPnl = sign * (g.price - leg.entryPrice) * contracts * multiplier;
    optionsPnl += legPnl;
    netDelta += sign * g.delta * contracts * multiplier;
    netGamma += sign * g.gamma * contracts * multiplier;
    netTheta += sign * g.theta * contracts * multiplier;
    netVega += sign * g.vega * contracts * multiplier;
  }

  const stockPnl = stockShares ? (spot - stockEntryPrice) * stockShares : 0;
  const totalPnl = Math.round((optionsPnl + stockPnl) * 100) / 100;

  return {
    totalPnl,
    optionsPnl: Math.round(optionsPnl * 100) / 100,
    stockPnl: Math.round(stockPnl * 100) / 100,
    netDelta: Math.round(netDelta * 1000) / 1000,
    netGamma: Math.round(netGamma * 10000) / 10000,
    netTheta: Math.round(netTheta * 100) / 100,
    netVega: Math.round(netVega * 100) / 100,
  };
}

/**
 * Fixed-fractional risk position sizing for US equities.
 */
export function calculatePositionSize({
  accountSize,
  riskPct,
  entryPrice,
  stopLossPrice,
  buyingPowerMultiplier = 1,
}) {
  const maxRiskDollars = Math.max(0, accountSize * (riskPct / 100));
  const riskPerShare = Math.abs(entryPrice - stopLossPrice);
  if (riskPerShare <= 0 || entryPrice <= 0) {
    return { maxRiskDollars, riskPerShare: 0, shares: 0, positionNotional: 0 };
  }
  const rawShares = Math.floor(maxRiskDollars / riskPerShare);
  const maxAffordableShares = Math.floor((accountSize * buyingPowerMultiplier) / entryPrice);
  const shares = Math.max(0, Math.min(rawShares, maxAffordableShares));
  return {
    maxRiskDollars: Math.round(maxRiskDollars * 100) / 100,
    riskPerShare: Math.round(riskPerShare * 10000) / 10000,
    shares,
    positionNotional: Math.round(shares * entryPrice * 100) / 100,
  };
}
