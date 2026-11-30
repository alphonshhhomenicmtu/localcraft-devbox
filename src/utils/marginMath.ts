import type { MarginPresetState } from '../types';

export const MARGIN_MODELS = ['saas', 'ecommerce', 'freelance'] as const;
export const MARGIN_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY'] as const;

export const MODEL_DEFAULTS: Record<MarginPresetState['model'], MarginPresetState> = {
  saas: {
    model: 'saas',
    currency: 'USD',
    unitPrice: 49,
    monthlyVolume: 180,
    gatewayPercent: 2.9,
    gatewayFixed: 0.3,
    taxPercent: 10,
    taxInclusive: false,
    unitCogs: 3.5,
    monthlyOverhead: 850,
    adSpendPerUnit: 11,
    refundRatePercent: 2.5,
    monthlyGrowthPercent: 6,
  },
  ecommerce: {
    model: 'ecommerce',
    currency: 'USD',
    unitPrice: 78,
    monthlyVolume: 320,
    gatewayPercent: 2.9,
    gatewayFixed: 0.3,
    taxPercent: 8.5,
    taxInclusive: true,
    unitCogs: 24,
    monthlyOverhead: 1400,
    adSpendPerUnit: 19,
    refundRatePercent: 4.5,
    monthlyGrowthPercent: 5,
  },
  freelance: {
    model: 'freelance',
    currency: 'USD',
    unitPrice: 2400,
    monthlyVolume: 4,
    gatewayPercent: 2.9,
    gatewayFixed: 0.3,
    taxPercent: 25,
    taxInclusive: false,
    unitCogs: 120,
    monthlyOverhead: 450,
    adSpendPerUnit: 150,
    refundRatePercent: 0,
    monthlyGrowthPercent: 3,
  },
};

/** Input bounds shared by the UI fields and the URL-preset sanitizer. */
export const MARGIN_BOUNDS: Record<
  Exclude<keyof MarginPresetState, 'model' | 'currency' | 'taxInclusive'>,
  { min: number; max: number }
> = {
  unitPrice: { min: 0, max: 1e9 },
  monthlyVolume: { min: 0, max: 1e9 },
  gatewayPercent: { min: 0, max: 30 },
  gatewayFixed: { min: 0, max: 1e6 },
  taxPercent: { min: 0, max: 60 },
  unitCogs: { min: 0, max: 1e9 },
  monthlyOverhead: { min: 0, max: 1e12 },
  adSpendPerUnit: { min: 0, max: 1e9 },
  refundRatePercent: { min: 0, max: 50 },
  monthlyGrowthPercent: { min: -10, max: 25 },
};

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Builds a safe calculator state from an untrusted share-link payload.
 * Unknown models/currencies fall back to defaults and every number is clamped,
 * so a crafted `#preset=` hash can never crash the page or produce NaN output.
 */
export function sanitizeMarginPreset(input: unknown): MarginPresetState {
  const raw = (input !== null && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const model = MARGIN_MODELS.includes(raw.model as MarginPresetState['model'])
    ? (raw.model as MarginPresetState['model'])
    : 'saas';
  const base = MODEL_DEFAULTS[model];
  const currency = MARGIN_CURRENCIES.includes(raw.currency as MarginPresetState['currency'])
    ? (raw.currency as MarginPresetState['currency'])
    : base.currency;

  const next: MarginPresetState = { ...base, model, currency };
  if (typeof raw.taxInclusive === 'boolean') next.taxInclusive = raw.taxInclusive;
  for (const key of Object.keys(MARGIN_BOUNDS) as Array<keyof typeof MARGIN_BOUNDS>) {
    const value = raw[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      next[key] = clampNumber(value, MARGIN_BOUNDS[key].min, MARGIN_BOUNDS[key].max);
    }
  }
  return next;
}

export interface PeriodResult {
  volume: number;
  /** List-price revenue: price × volume (tax-inclusive when prices include VAT). */
  grossRevenue: number;
  refunds: number;
  /** VAT that reduces the merchant's revenue (only when prices are tax-inclusive). */
  taxAmount: number;
  /** VAT charged on top of the price and remitted as a pass-through (tax-exclusive pricing). */
  taxPassThrough: number;
  gatewayFees: number;
  variableCogs: number;
  adSpend: number;
  overhead: number;
  totalCosts: number;
  netProfit: number;
  netMarginPct: number;
}

/**
 * Profit & loss for one period.
 *
 * Tax handling:
 * - Inclusive: the listed price already contains VAT, so the VAT share of
 *   post-refund revenue is carved out of the merchant's revenue.
 * - Exclusive: VAT is added on top of the price at checkout and remitted, so it
 *   does not reduce profit. The processor still charges its percentage fee on
 *   the full amount collected (price + VAT).
 *
 * Gateway fees are charged on every original transaction; processors generally
 * do not return them on refunds.
 */
export function computePeriod(state: MarginPresetState, rawVolume: number): PeriodResult {
  const volume = Math.max(0, rawVolume);
  const taxRate = Math.max(0, state.taxPercent) / 100;
  const refundRate = clampNumber(state.refundRatePercent, 0, 100) / 100;

  const grossRevenue = state.unitPrice * volume;
  const refunds = grossRevenue * refundRate;
  const revenueAfterRefunds = grossRevenue - refunds;

  const taxAmount = state.taxInclusive ? revenueAfterRefunds - revenueAfterRefunds / (1 + taxRate) : 0;
  const taxPassThrough = state.taxInclusive ? 0 : revenueAfterRefunds * taxRate;

  const amountCharged = state.taxInclusive ? grossRevenue : grossRevenue * (1 + taxRate);
  const gatewayFees = amountCharged * (state.gatewayPercent / 100) + state.gatewayFixed * volume;

  const variableCogs = state.unitCogs * volume;
  const adSpend = state.adSpendPerUnit * volume;
  const overhead = state.monthlyOverhead;

  const totalCosts = refunds + taxAmount + gatewayFees + variableCogs + adSpend + overhead;
  const netProfit = grossRevenue - totalCosts;
  const netMarginPct = grossRevenue > 0 ? (netProfit / grossRevenue) * 100 : 0;

  return {
    volume,
    grossRevenue,
    refunds,
    taxAmount,
    taxPassThrough,
    gatewayFees,
    variableCogs,
    adSpend,
    overhead,
    totalCosts,
    netProfit,
    netMarginPct,
  };
}

/** Per-unit contribution after refunds, VAT, gateway fees and COGS, before ad spend. */
export function unitContributionBeforeAds(state: MarginPresetState): number {
  const p = computePeriod({ ...state, monthlyOverhead: 0, adSpendPerUnit: 0 }, 1);
  return p.netProfit;
}

/**
 * Break-even ROAS = revenue / ad spend at which ad-driven sales stop losing money
 * (fixed overhead excluded) = unit price / unit contribution before ads.
 * Returns Infinity when every sale loses money before advertising.
 */
export function breakEvenRoas(state: MarginPresetState): number {
  const contribution = unitContributionBeforeAds(state);
  if (state.unitPrice <= 0 || contribution <= 0) return Infinity;
  return state.unitPrice / contribution;
}

/** Monthly units needed to cover fixed overhead. Infinity if each unit loses money after ads. */
export function breakEvenUnits(state: MarginPresetState): number {
  const perUnit = unitContributionBeforeAds(state) - state.adSpendPerUnit;
  if (perUnit <= 0) return Infinity;
  if (state.monthlyOverhead <= 0) return 0;
  return Math.ceil(state.monthlyOverhead / perUnit - 1e-9);
}

export interface ProjectionRow {
  month: number;
  label: string;
  volume: number;
  grossRevenue: number;
  totalCosts: number;
  netProfit: number;
  marginPct: number;
  cumulativeProfit: number;
}

export function projectTwelveMonths(state: MarginPresetState): ProjectionRow[] {
  const baseVolume = Math.max(0, state.monthlyVolume);
  let cumulative = 0;
  return Array.from({ length: 12 }, (_, idx) => {
    const growthFactor = Math.pow(1 + state.monthlyGrowthPercent / 100, idx);
    const period = computePeriod(state, Math.round(baseVolume * growthFactor));
    cumulative += period.netProfit;
    return {
      month: idx + 1,
      label: `M${idx + 1}`,
      volume: period.volume,
      grossRevenue: period.grossRevenue,
      totalCosts: period.totalCosts,
      netProfit: period.netProfit,
      marginPct: period.netMarginPct,
      cumulativeProfit: cumulative,
    };
  });
}

export interface MarginMetrics extends PeriodResult {
  breakEvenRoas: number;
  actualRoas: number;
  breakEvenUnits: number;
  netPerTransaction: number;
  months: ProjectionRow[];
  annualGross: number;
  annualProfit: number;
}

export function computeMarginMetrics(state: MarginPresetState): MarginMetrics {
  const period = computePeriod(state, state.monthlyVolume);
  const months = projectTwelveMonths(state);
  return {
    ...period,
    breakEvenRoas: breakEvenRoas(state),
    actualRoas: period.adSpend > 0 ? period.grossRevenue / period.adSpend : Infinity,
    breakEvenUnits: breakEvenUnits(state),
    netPerTransaction: period.volume > 0 ? period.netProfit / period.volume : 0,
    months,
    annualGross: months.reduce((s, r) => s + r.grossRevenue, 0),
    annualProfit: months.reduce((s, r) => s + r.netProfit, 0),
  };
}
