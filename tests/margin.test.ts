import { describe, expect, it } from 'vitest';
import type { MarginPresetState } from '../src/types';
import {
  MODEL_DEFAULTS,
  breakEvenRoas,
  breakEvenUnits,
  computeMarginMetrics,
  computePeriod,
  projectTwelveMonths,
  sanitizeMarginPreset,
  unitContributionBeforeAds,
} from '../src/utils/marginMath';

/** $100 item, 10 sales, 3% + $0.30 gateway, $20 COGS, $10 ads/unit, $100 overhead, no tax, no refunds. */
const base: MarginPresetState = {
  model: 'ecommerce',
  currency: 'USD',
  unitPrice: 100,
  monthlyVolume: 10,
  gatewayPercent: 3,
  gatewayFixed: 0.3,
  taxPercent: 0,
  taxInclusive: false,
  unitCogs: 20,
  monthlyOverhead: 100,
  adSpendPerUnit: 10,
  refundRatePercent: 0,
  monthlyGrowthPercent: 0,
};

describe('net margin (hand-checked)', () => {
  it('computes a simple P&L', () => {
    const p = computePeriod(base, 10);
    expect(p.grossRevenue).toBe(1000);
    expect(p.gatewayFees).toBeCloseTo(33, 10); // 3% of 1000 + 0.30 × 10
    expect(p.variableCogs).toBe(200);
    expect(p.adSpend).toBe(100);
    expect(p.netProfit).toBeCloseTo(567, 10); // 1000 − 33 − 200 − 100 − 100
    expect(p.netMarginPct).toBeCloseTo(56.7, 10);
    expect(p.totalCosts + p.netProfit).toBeCloseTo(p.grossRevenue, 10);
  });

  it('tax-inclusive prices carve VAT out of revenue', () => {
    const p = computePeriod({ ...base, taxPercent: 20, taxInclusive: true }, 10);
    expect(p.taxAmount).toBeCloseTo(1000 - 1000 / 1.2, 10); // 166.67
    expect(p.taxPassThrough).toBe(0);
    expect(p.netProfit).toBeCloseTo(567 - 1000 / 6, 10); // 400.33
  });

  it('tax-exclusive VAT is a pass-through, but the gateway fee applies to the VAT-inclusive charge', () => {
    // Regression: the old model deducted exclusive VAT from profit, which made
    // adding VAT on top of a price look *less* profitable than including it.
    const p = computePeriod({ ...base, taxPercent: 20, taxInclusive: false }, 10);
    expect(p.taxAmount).toBe(0);
    expect(p.taxPassThrough).toBeCloseTo(200, 10);
    expect(p.gatewayFees).toBeCloseTo(0.03 * 1200 + 3, 10); // 39
    expect(p.netProfit).toBeCloseTo(561, 10);
  });

  it('refunds reduce revenue and the VAT base; gateway fees are not returned', () => {
    const p = computePeriod({ ...base, refundRatePercent: 10, taxPercent: 20, taxInclusive: true }, 10);
    expect(p.refunds).toBeCloseTo(100, 10);
    expect(p.taxAmount).toBeCloseTo(900 - 900 / 1.2, 10); // 150
    expect(p.gatewayFees).toBeCloseTo(33, 10);
    expect(p.netProfit).toBeCloseTo(1000 - 100 - 150 - 33 - 200 - 100 - 100, 10); // 317
  });

  it('zero volume gives zero revenue, overhead-only loss and a 0% (not NaN) margin', () => {
    const p = computePeriod(base, 0);
    expect(p.netProfit).toBe(-100);
    expect(p.netMarginPct).toBe(0);
  });
});

describe('break-even ROAS & volume', () => {
  it('break-even ROAS = price / unit contribution before ads', () => {
    expect(unitContributionBeforeAds(base)).toBeCloseTo(76.7, 10); // 100 − 3.30 − 20
    expect(breakEvenRoas(base)).toBeCloseTo(100 / 76.7, 10); // ≈ 1.304×
  });

  it('at exactly break-even ROAS, ad-driven contribution is zero', () => {
    const roas = breakEvenRoas(base);
    const adsPerUnit = base.unitPrice / roas;
    const p = computePeriod({ ...base, adSpendPerUnit: adsPerUnit, monthlyOverhead: 0 }, 10);
    expect(p.netProfit).toBeCloseTo(0, 8);
  });

  it('break-even units is the first volume that covers overhead', () => {
    const state = { ...base, monthlyOverhead: 1000 };
    const units = breakEvenUnits(state); // 1000 / 66.7 = 14.99 → 15
    expect(units).toBe(15);
    expect(computePeriod(state, units).netProfit).toBeGreaterThanOrEqual(0);
    expect(computePeriod(state, units - 1).netProfit).toBeLessThan(0);
  });

  it('does not round an exact integer break-even up by one', () => {
    // contribution after ads = 100 − 0 − 50 = 50; overhead 500 → exactly 10 units
    const state = { ...base, gatewayPercent: 0, gatewayFixed: 0, unitCogs: 40, adSpendPerUnit: 10, monthlyOverhead: 500 };
    expect(breakEvenUnits(state)).toBe(10);
  });

  it('returns Infinity when every sale loses money', () => {
    const losing = { ...base, unitCogs: 120 };
    expect(breakEvenRoas(losing)).toBe(Infinity);
    expect(breakEvenUnits(losing)).toBe(Infinity);
    expect(breakEvenRoas({ ...base, unitPrice: 0 })).toBe(Infinity);
  });

  it('per-unit math scales linearly with the P&L', () => {
    for (const preset of Object.values(MODEL_DEFAULTS)) {
      const vol = preset.monthlyVolume;
      const fromUnits = vol * (unitContributionBeforeAds(preset) - preset.adSpendPerUnit) - preset.monthlyOverhead;
      expect(computePeriod(preset, vol).netProfit).toBeCloseTo(fromUnits, 6);
    }
  });

  it('actual ROAS is gross revenue over ad spend', () => {
    expect(computeMarginMetrics(base).actualRoas).toBeCloseTo(10, 10);
    expect(computeMarginMetrics({ ...base, adSpendPerUnit: 0 }).actualRoas).toBe(Infinity);
  });
});

describe('12-month projection', () => {
  it('is flat with 0% growth and accumulates profit', () => {
    const months = projectTwelveMonths(base);
    expect(months).toHaveLength(12);
    expect(new Set(months.map((m) => m.volume))).toEqual(new Set([10]));
    expect(months[11].cumulativeProfit).toBeCloseTo(12 * 567, 6);
  });

  it('compounds volume growth from month 1', () => {
    const months = projectTwelveMonths({ ...base, monthlyVolume: 100, monthlyGrowthPercent: 10 });
    expect(months.slice(0, 3).map((m) => m.volume)).toEqual([100, 110, 121]);
    const metrics = computeMarginMetrics({ ...base, monthlyVolume: 100, monthlyGrowthPercent: 10 });
    expect(metrics.annualProfit).toBeCloseTo(months[11].cumulativeProfit, 6);
  });
});

describe('share-link sanitizer', () => {
  it('falls back on unknown model/currency instead of crashing', () => {
    const s = sanitizeMarginPreset({ model: 'evil', currency: 'XYZ', unitPrice: 10 });
    expect(s.model).toBe('saas');
    expect(s.currency).toBe('USD');
    expect(s.unitPrice).toBe(10);
  });

  it('ignores non-numeric values and clamps out-of-range ones', () => {
    const s = sanitizeMarginPreset({
      model: 'freelance',
      unitPrice: 'abc',
      refundRatePercent: 500,
      monthlyGrowthPercent: -90,
      taxPercent: Number.NaN,
      taxInclusive: 'yes',
    });
    expect(s.unitPrice).toBe(MODEL_DEFAULTS.freelance.unitPrice);
    expect(s.refundRatePercent).toBe(50);
    expect(s.monthlyGrowthPercent).toBe(-10);
    expect(s.taxPercent).toBe(MODEL_DEFAULTS.freelance.taxPercent);
    expect(s.taxInclusive).toBe(MODEL_DEFAULTS.freelance.taxInclusive);
    expect(Number.isFinite(computeMarginMetrics(s).netProfit)).toBe(true);
  });

  it('handles null and primitive payloads', () => {
    expect(sanitizeMarginPreset(null)).toEqual(MODEL_DEFAULTS.saas);
    expect(sanitizeMarginPreset(42)).toEqual(MODEL_DEFAULTS.saas);
  });
});
