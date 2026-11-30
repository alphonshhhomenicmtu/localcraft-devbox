import { Download, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CopyButton } from '../components/CopyButton';
import { MarginPresetState } from '../types';
import { MODEL_DEFAULTS, computeMarginMetrics, sanitizeMarginPreset } from '../utils/marginMath';
import { downloadTextFile } from '../utils/presetUrl';

const CURRENCY_META: Record<MarginPresetState['currency'], { symbol: string; locale: string; decimals: number }> = {
  USD: { symbol: '$', locale: 'en-US', decimals: 2 },
  EUR: { symbol: '€', locale: 'de-DE', decimals: 2 },
  GBP: { symbol: '£', locale: 'en-GB', decimals: 2 },
  JPY: { symbol: '¥', locale: 'ja-JP', decimals: 0 },
};

interface MarginCalculatorToolProps {
  initialPreset?: Record<string, unknown>;
  onExportStateChange?: (state: { subTab: string; data: Record<string, unknown> }) => void;
}

export function MarginCalculatorTool({
  initialPreset,
  onExportStateChange,
}: MarginCalculatorToolProps) {
  const [state, setState] = useState<MarginPresetState>(() =>
    initialPreset ? sanitizeMarginPreset(initialPreset) : MODEL_DEFAULTS.saas
  );

  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);
  const [showMonthlyTable, setShowMonthlyTable] = useState<boolean>(false);

  useEffect(() => {
    onExportStateChange?.({
      subTab: state.model,
      data: state as unknown as Record<string, unknown>,
    });
  }, [state, onExportStateChange]);

  const update = <K extends keyof MarginPresetState>(key: K, value: MarginPresetState[K]) => {
    setState((prev) => ({ ...prev, [key]: value }));
  };

  const applyModelPreset = (model: MarginPresetState['model']) => {
    setState({ ...MODEL_DEFAULTS[model], currency: state.currency });
  };

  const curr = CURRENCY_META[state.currency];
  const fmtMoney = (val: number, compact = false) => {
    if (!Number.isFinite(val)) return '—';
    return new Intl.NumberFormat(curr.locale, {
      style: 'currency',
      currency: state.currency,
      maximumFractionDigits: compact ? 0 : curr.decimals,
      minimumFractionDigits: compact ? 0 : curr.decimals,
    }).format(val);
  };

  // Core financial model (month 1 baseline + 12-month projection) lives in utils/marginMath.ts
  const metrics = useMemo(() => {
    const result = computeMarginMetrics(state);
    const breakdown = [
      { label: 'Net Profit', amount: Math.max(0, result.netProfit), color: 'bg-emerald-600 dark:bg-emerald-500' },
      { label: 'COGS / Hosting', amount: result.variableCogs, color: 'bg-blue-600 dark:bg-blue-500' },
      { label: 'Ad Spend / CAC', amount: result.adSpend, color: 'bg-amber-500 dark:bg-amber-400' },
      { label: 'Tax / VAT', amount: result.taxAmount, color: 'bg-zinc-500 dark:bg-zinc-400' },
      { label: 'Gateway Fees', amount: result.gatewayFees, color: 'bg-sky-500 dark:bg-sky-400' },
      { label: 'Fixed Overhead', amount: result.overhead, color: 'bg-zinc-700 dark:bg-zinc-600' },
      { label: 'Refunds', amount: result.refunds, color: 'bg-red-500 dark:bg-red-400' },
    ];
    return { ...result, breakdown };
  }, [state]);

  const handleExportCsv = () => {
    const header = [
      'Month',
      'Orders / Units',
      `Gross Revenue (${state.currency})`,
      `Total Costs (${state.currency})`,
      `Net Profit (${state.currency})`,
      'Net Margin (%)',
      `Cumulative Net Profit (${state.currency})`,
    ];
    const rows = metrics.months.map((m) => [
      `Month ${m.month}`,
      m.volume,
      m.grossRevenue.toFixed(2),
      m.totalCosts.toFixed(2),
      m.netProfit.toFixed(2),
      m.marginPct.toFixed(2),
      m.cumulativeProfit.toFixed(2),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    downloadTextFile(`localcraft-${state.model}-margin-projection.csv`, csv, 'text/csv;charset=utf-8');
  };

  const markdownSummary = useMemo(() => {
    return [
      `### ${state.model.toUpperCase()} Net Margin Summary (${state.currency})`,
      `- Monthly Gross Revenue: ${fmtMoney(metrics.grossRevenue)} (${state.monthlyVolume} × ${fmtMoney(state.unitPrice)})`,
      `- Monthly Net Profit: ${fmtMoney(metrics.netProfit)} (${metrics.netMarginPct.toFixed(1)}% margin)`,
      `- 12-Month Projected Revenue: ${fmtMoney(metrics.annualGross)} | Net Profit: ${fmtMoney(metrics.annualProfit)}`,
      `- Break-Even ROAS: ${Number.isFinite(metrics.breakEvenRoas) ? `${metrics.breakEvenRoas.toFixed(2)}x` : 'N/A'}`,
      `- Break-Even Monthly Volume: ${Number.isFinite(metrics.breakEvenUnits) ? `${metrics.breakEvenUnits} units` : 'Unprofitable per unit'}`,
    ].join('\n');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metrics, state]);

  const chartMax = useMemo(() => {
    const maxVal = Math.max(
      1,
      ...metrics.months.map((m) => Math.max(m.grossRevenue, Math.abs(m.netProfit)))
    );
    return maxVal * 1.12;
  }, [metrics.months]);

  const activeMonthRow = hoveredMonth !== null ? metrics.months[hoveredMonth] : metrics.months[11];

  const marginHealth =
    metrics.netMarginPct >= 25
      ? { label: 'Healthy', cls: 'text-emerald-700 dark:text-emerald-400' }
      : metrics.netMarginPct >= 10
        ? { label: 'Moderate', cls: 'text-amber-700 dark:text-amber-400' }
        : { label: metrics.netMarginPct >= 0 ? 'Tight' : 'Net Loss', cls: 'text-red-600 dark:text-red-400' };

  return (
    <div className="space-y-5">
      {/* Top Presets, Currency & Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
          role="tablist"
          aria-label="Business model preset"
        >
          {(
            [
              ['saas', 'SaaS Subscription'],
              ['ecommerce', 'E-Commerce DTC'],
              ['freelance', 'Freelance / Agency'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={state.model === id}
              onClick={() => applyModelPreset(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                state.model === id
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={state.currency}
            onChange={(e) => update('currency', e.target.value as MarginPresetState['currency'])}
            aria-label="Currency"
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-mono font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
          >
            <option value="USD">USD ($)</option>
            <option value="EUR">EUR (€)</option>
            <option value="GBP">GBP (£)</option>
            <option value="JPY">JPY (¥)</option>
          </select>

          <button
            type="button"
            onClick={() => applyModelPreset(state.model)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>

          <CopyButton text={markdownSummary} label="Copy Summary" />

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* 4-Column Tabular KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-4 space-y-1">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Monthly Net Profit
          </div>
          <div
            className={`text-2xl font-mono font-semibold tabular-nums tracking-tight ${
              metrics.netProfit >= 0
                ? 'text-zinc-900 dark:text-zinc-100'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {fmtMoney(metrics.netProfit)}
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            12-mo projected: {fmtMoney(metrics.annualProfit, true)}
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium">
            <span className="text-zinc-500 dark:text-zinc-400">Net Profit Margin</span>
            <span className={marginHealth.cls}>{marginHealth.label}</span>
          </div>
          <div className="text-2xl font-mono font-semibold tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100">
            {metrics.netMarginPct.toFixed(1)}%
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            Gross revenue: {fmtMoney(metrics.grossRevenue, true)}/mo
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-4 space-y-1">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Break-Even ROAS
          </div>
          <div className="text-2xl font-mono font-semibold tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100">
            {Number.isFinite(metrics.breakEvenRoas) ? `${metrics.breakEvenRoas.toFixed(2)}×` : 'N/A'}
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            Current ROAS: {Number.isFinite(metrics.actualRoas) ? `${metrics.actualRoas.toFixed(2)}×` : 'Organic (∞)'}
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-4 space-y-1">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Net Take-Home / Unit
          </div>
          <div className="text-2xl font-mono font-semibold tabular-nums tracking-tight text-zinc-900 dark:text-zinc-100">
            {fmtMoney(metrics.netPerTransaction)}
          </div>
          <div className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
            Break-even vol:{' '}
            {Number.isFinite(metrics.breakEvenUnits) ? `${metrics.breakEvenUnits}/mo` : 'Negative unit margin'}
          </div>
        </div>
      </div>

      {/* Main Split: Inputs (Left) + Breakdown & Chart (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Parameter Inputs */}
        <div className="xl:col-span-5 rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-5 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Revenue & Cost Assumptions
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Adjust any input to recalculate unit economics and 12-month cashflow in real time.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <NumericField
              label={state.model === 'freelance' ? 'Retainer / Project Fee' : 'Unit / Plan Price'}
              prefix={curr.symbol}
              value={state.unitPrice}
              min={0}
              step={1}
              onChange={(v) => update('unitPrice', v)}
            />
            <NumericField
              label={state.model === 'freelance' ? 'Active Clients / mo' : 'Monthly Volume'}
              suffix="units"
              value={state.monthlyVolume}
              min={0}
              step={1}
              onChange={(v) => update('monthlyVolume', Math.round(v))}
            />
            <NumericField
              label="Gateway Fee (%)"
              suffix="%"
              value={state.gatewayPercent}
              min={0}
              max={30}
              step={0.1}
              onChange={(v) => update('gatewayPercent', v)}
            />
            <NumericField
              label="Gateway Fixed Fee"
              prefix={curr.symbol}
              value={state.gatewayFixed}
              min={0}
              step={0.05}
              onChange={(v) => update('gatewayFixed', v)}
            />
            <NumericField
              label="Tax / VAT Rate"
              suffix="%"
              value={state.taxPercent}
              min={0}
              max={60}
              step={0.5}
              onChange={(v) => update('taxPercent', v)}
            />
            <div className="flex flex-col justify-end">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Tax Treatment
              </span>
              <div className="inline-flex items-center p-0.5 rounded-md bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 h-[34px]">
                <button
                  type="button"
                  onClick={() => update('taxInclusive', false)}
                  className={`flex-1 h-full text-xs font-medium rounded ${
                    !state.taxInclusive
                      ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Exclusive
                </button>
                <button
                  type="button"
                  onClick={() => update('taxInclusive', true)}
                  className={`flex-1 h-full text-xs font-medium rounded ${
                    state.taxInclusive
                      ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Inclusive
                </button>
              </div>
            </div>
            <NumericField
              label={state.model === 'saas' ? 'Hosting / COGS per User' : 'Unit COGS / Fulfillment'}
              prefix={curr.symbol}
              value={state.unitCogs}
              min={0}
              step={0.5}
              onChange={(v) => update('unitCogs', v)}
            />
            <NumericField
              label="Ad Spend / CAC per Unit"
              prefix={curr.symbol}
              value={state.adSpendPerUnit}
              min={0}
              step={1}
              onChange={(v) => update('adSpendPerUnit', v)}
            />
            <NumericField
              label="Refund / Chargeback Rate"
              suffix="%"
              value={state.refundRatePercent}
              min={0}
              max={50}
              step={0.5}
              onChange={(v) => update('refundRatePercent', v)}
            />
            <NumericField
              label="Fixed Monthly Overhead"
              prefix={curr.symbol}
              value={state.monthlyOverhead}
              min={0}
              step={50}
              onChange={(v) => update('monthlyOverhead', v)}
            />
          </div>

          <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="growth-slider" className="font-medium text-zinc-700 dark:text-zinc-300">
                Monthly Compound Volume Growth
              </label>
              <span className="font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                {state.monthlyGrowthPercent > 0 ? `+${state.monthlyGrowthPercent}%` : `${state.monthlyGrowthPercent}%`} / mo
              </span>
            </div>
            <input
              id="growth-slider"
              type="range"
              min={-10}
              max={25}
              step={1}
              value={state.monthlyGrowthPercent}
              onChange={(e) => update('monthlyGrowthPercent', Number(e.target.value))}
              className="w-full accent-blue-600"
            />
          </div>
        </div>

        {/* Right Column: Cost Breakdown + 12-Month Projection Chart */}
        <div className="xl:col-span-7 space-y-5">
          {/* Proportional Allocation Bar & Ledger */}
          <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Monthly Revenue & Fee Breakdown
              </h3>
              <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                Gross {fmtMoney(metrics.grossRevenue)}
              </span>
            </div>

            {/* Stacked distribution bar */}
            <div className="h-3 w-full rounded-md bg-zinc-100 dark:bg-zinc-800 overflow-hidden flex">
              {metrics.grossRevenue > 0 &&
                metrics.breakdown.map((seg) => {
                  const pct = (seg.amount / metrics.grossRevenue) * 100;
                  if (pct <= 0.3) return null;
                  return (
                    <div
                      key={seg.label}
                      title={`${seg.label}: ${fmtMoney(seg.amount)} (${pct.toFixed(1)}%)`}
                      className={`${seg.color} h-full transition-all duration-200`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  );
                })}
            </div>

            {/* Itemized Ledger Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    <th className="py-2 pr-3">Line Item</th>
                    <th className="py-2 px-3 text-right">Monthly</th>
                    <th className="py-2 px-3 text-right">Per Unit</th>
                    <th className="py-2 pl-3 text-right">% of Gross</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 text-xs font-mono tabular-nums">
                  {[
                    { name: 'Gross Revenue', val: metrics.grossRevenue, sign: '', bold: true },
                    { name: 'Refunds & Chargebacks', val: -metrics.refunds, sign: '-' },
                    {
                      name: state.taxInclusive
                        ? 'Tax / VAT (Incl. in price)'
                        : `Tax / VAT (Excl., ${fmtMoney(metrics.taxPassThrough)} collected & remitted)`,
                      val: -metrics.taxAmount,
                      sign: '-',
                    },
                    { name: 'Payment Gateway Fees', val: -metrics.gatewayFees, sign: '-' },
                    { name: 'Variable COGS / Hosting', val: -metrics.variableCogs, sign: '-' },
                    { name: 'Ad Spend / CAC', val: -metrics.adSpend, sign: '-' },
                    { name: 'Fixed Monthly Overhead', val: -metrics.overhead, sign: '-' },
                  ].map((row) => {
                    const pct = metrics.grossRevenue > 0 ? (Math.abs(row.val) / metrics.grossRevenue) * 100 : 0;
                    const perUnit = state.monthlyVolume > 0 ? row.val / state.monthlyVolume : 0;
                    return (
                      <tr key={row.name}>
                        <td className={`py-2 pr-3 font-sans ${row.bold ? 'font-semibold text-zinc-900 dark:text-zinc-100' : 'text-zinc-600 dark:text-zinc-400'}`}>
                          {row.name}
                        </td>
                        <td className={`py-2 px-3 text-right ${row.bold ? 'font-semibold text-zinc-900 dark:text-zinc-100' : 'text-zinc-700 dark:text-zinc-300'}`}>
                          {fmtMoney(row.val)}
                        </td>
                        <td className="py-2 px-3 text-right text-zinc-500 dark:text-zinc-400">
                          {fmtMoney(perUnit)}
                        </td>
                        <td className="py-2 pl-3 text-right text-zinc-500 dark:text-zinc-400">
                          {pct.toFixed(1)}%
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="border-t-2 border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950/40">
                    <td className="py-2.5 pr-3 font-sans font-semibold text-zinc-900 dark:text-zinc-100">
                      Net Profit
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-semibold ${
                        metrics.netProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {fmtMoney(metrics.netProfit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-zinc-800 dark:text-zinc-200">
                      {fmtMoney(metrics.netPerTransaction)}
                    </td>
                    <td
                      className={`py-2.5 pl-3 text-right font-semibold ${
                        metrics.netProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {metrics.netMarginPct.toFixed(1)}%
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* 12-Month Revenue vs Net Profit Projection Chart */}
          <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/70 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  12-Month Revenue & Net Profit Projection
                </h3>
                <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {activeMonthRow
                    ? `Month ${activeMonthRow.month}: Rev ${fmtMoney(activeMonthRow.grossRevenue, true)} · Profit ${fmtMoney(activeMonthRow.netProfit, true)} · Cum. ${fmtMoney(activeMonthRow.cumulativeProfit, true)}`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
                  <span className="w-2.5 h-2.5 rounded-xs bg-zinc-300 dark:bg-zinc-700" />
                  <span>Gross Rev</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 dark:bg-blue-500" />
                  <span>Net Profit</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowMonthlyTable((v) => !v)}
                  className="text-blue-600 dark:text-blue-400 font-medium hover:underline whitespace-nowrap"
                >
                  {showMonthlyTable ? 'Chart View' : 'Table View'}
                </button>
              </div>
            </div>

            {!showMonthlyTable ? (
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox="0 0 600 220"
                  className="w-full min-w-[460px] h-[220px]"
                  role="img"
                  aria-label="12-month revenue and net profit bar chart"
                >
                  {/* Subtle horizontal grid lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                    const y = 185 - t * 165;
                    return (
                      <g key={t}>
                        <line
                          x1={48}
                          y1={y}
                          x2={590}
                          y2={y}
                          stroke="currentColor"
                          className="text-zinc-200 dark:text-zinc-800"
                          strokeWidth={1}
                        />
                        <text
                          x={42}
                          y={y + 3.5}
                          textAnchor="end"
                          className="fill-zinc-400 dark:fill-zinc-500 font-mono text-[10px]"
                        >
                          {t === 0
                            ? '0'
                            : `${curr.symbol}${Math.round((chartMax * t) / 1000)}k`}
                        </text>
                      </g>
                    );
                  })}

                  {/* Bars for Month 1..12 */}
                  {metrics.months.map((m, idx) => {
                    const groupX = 56 + idx * 44;
                    const revH = Math.max(2, (m.grossRevenue / chartMax) * 165);
                    const profH = Math.max(2, (Math.max(0, m.netProfit) / chartMax) * 165);
                    const isHovered = hoveredMonth === idx;
                    return (
                      <g
                        key={m.month}
                        onMouseEnter={() => setHoveredMonth(idx)}
                        onMouseLeave={() => setHoveredMonth(null)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={groupX - 4}
                          y={16}
                          width={38}
                          height={174}
                          rx={4}
                          className={
                            isHovered
                              ? 'fill-zinc-100/80 dark:fill-zinc-800/50'
                              : 'fill-transparent'
                          }
                        />
                        {/* Gross Revenue Bar */}
                        <rect
                          x={groupX}
                          y={185 - revH}
                          width={14}
                          height={revH}
                          rx={2}
                          className="fill-zinc-300 dark:fill-zinc-700 transition-all duration-150"
                        />
                        {/* Net Profit Bar */}
                        <rect
                          x={groupX + 16}
                          y={185 - profH}
                          width={14}
                          height={profH}
                          rx={2}
                          className={
                            m.netProfit >= 0
                              ? 'fill-blue-600 dark:fill-blue-500 transition-all duration-150'
                              : 'fill-red-500 dark:fill-red-400 transition-all duration-150'
                          }
                        />
                        <text
                          x={groupX + 15}
                          y={204}
                          textAnchor="middle"
                          className={`font-mono text-[10px] ${
                            isHovered
                              ? 'fill-zinc-900 dark:fill-zinc-100 font-semibold'
                              : 'fill-zinc-500 dark:fill-zinc-400'
                          }`}
                        >
                          {m.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      <th className="py-2 pr-3">Month</th>
                      <th className="py-2 px-3 text-right">Units</th>
                      <th className="py-2 px-3 text-right">Gross Rev</th>
                      <th className="py-2 px-3 text-right">Net Profit</th>
                      <th className="py-2 pl-3 text-right">Cumulative</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70 font-mono text-xs tabular-nums">
                    {metrics.months.map((m) => (
                      <tr key={m.month}>
                        <td className="py-2 pr-3 text-zinc-700 dark:text-zinc-300">Month {m.month}</td>
                        <td className="py-2 px-3 text-right text-zinc-500 dark:text-zinc-400">{m.volume}</td>
                        <td className="py-2 px-3 text-right text-zinc-700 dark:text-zinc-300">
                          {fmtMoney(m.grossRevenue, true)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-medium ${
                            m.netProfit >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {fmtMoney(m.netProfit, true)}
                        </td>
                        <td className="py-2 pl-3 text-right text-zinc-900 dark:text-zinc-100">
                          {fmtMoney(m.cumulativeProfit, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface NumericFieldProps {
  label: string;
  value: number;
  onChange: (val: number) => void;
  prefix?: string;
  suffix?: string;
  min?: number;
  max?: number;
  step?: number;
}

function NumericField({
  label,
  value,
  onChange,
  prefix,
  suffix,
  min = 0,
  max,
  step = 1,
}: NumericFieldProps) {
  return (
    <div>
      <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5 truncate">
        {label}
      </label>
      <div className="flex items-center rounded-md border border-zinc-200 bg-zinc-50 focus-within:border-blue-500 dark:border-zinc-800 dark:bg-zinc-950 px-2.5 h-[34px]">
        {prefix && (
          <span className="font-mono text-xs text-zinc-400 mr-1.5 select-none">{prefix}</span>
        )}
        <input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const parsed = parseFloat(e.target.value);
            onChange(Number.isFinite(parsed) ? Math.min(max ?? Infinity, Math.max(min, parsed)) : min);
          }}
          className="w-full bg-transparent font-mono text-xs tabular-nums text-zinc-900 focus:outline-none dark:text-zinc-100"
        />
        {suffix && (
          <span className="font-mono text-xs text-zinc-400 ml-1.5 select-none">{suffix}</span>
        )}
      </div>
    </div>
  );
}
