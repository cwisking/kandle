/**
 * The price pane's automatic range: it fits the visible bars, not the indicator lines.
 *
 * The engine fits every line on the pane, so a far-off line such as a 200 EMA on a higher
 * timeframe squeezes the candles into a sliver. Here only the bars count, plus the few
 * indicators that stand in for them (Heikin Ashi bars, compared symbols). Other lines may
 * run off the top or bottom.
 */
import type { AxisCreateRangeParams, AxisRange, Chart, YAxisOverride } from 'klinecharts';

export const CANDLE_PANE = 'candle_pane';

/** Indicators drawn in place of, or next to, the bars, so the range makes room for them. */
const fitted = new Set<string>();

/** Lets an indicator on the price pane widen the range, as the bars do. */
export function fitPriceRangeTo(indicatorName: string): void {
  fitted.add(indicatorName);
}

/** Vertical pan per chart, as a fraction of the visible price range. */
const offsets = new WeakMap<object, number>();

export function setPanOffset(chart: Chart, offset: number): void {
  offsets.set(chart, offset);
}

export function panOffset(chart: Chart): number {
  return offsets.get(chart) ?? 0;
}

/** Shift a range by a fraction of its own size. */
export function shiftRange(range: AxisRange, fraction: number): AxisRange {
  if (!fraction) return range;
  const d = range.range * fraction;
  const r = range.realRange * fraction;
  return {
    ...range,
    from: range.from + d,
    to: range.to + d,
    realFrom: range.realFrom + r,
    realTo: range.realTo + r,
    displayFrom: range.displayFrom + d,
    displayTo: range.displayTo + d,
  };
}

type FitChart = Pick<Chart, 'getDataList' | 'getVisibleRange' | 'getStyles' | 'getIndicators'>;

/** Lowest and highest price of the visible bars and fitted indicators; null with nothing on screen. */
export function visiblePriceExtent(chart: FitChart, paneId = CANDLE_PANE): { min: number; max: number } | null {
  const bars = chart.getDataList();
  const { from, to } = chart.getVisibleRange();
  const start = Math.max(0, from);
  const end = Math.min(bars.length, to);
  const candle = chart.getStyles().candle;
  const lineOnly = candle.type === 'area';
  const valueKey = candle.area.value;
  let min = Infinity;
  let max = -Infinity;
  const take = (v: unknown) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return;
    if (v < min) min = v;
    if (v > max) max = v;
  };
  const extra = fitted.size ? chart.getIndicators({ paneId }).filter((i) => fitted.has(i.name)) : [];
  for (let i = start; i < end; i++) {
    const bar = bars[i];
    if (bar) {
      if (lineOnly) take(bar[valueKey]);
      else {
        take(bar.low);
        take(bar.high);
      }
    }
    for (const ind of extra) {
      const row = (ind.result as Array<Record<string, unknown> | undefined>)[i];
      if (row) for (const fig of ind.figures) take(row[fig.key]);
    }
  }
  return min <= max ? { min, max } : null;
}

/** A plain price range in the form each of the engine's axis types expects. */
export function scaleRange(name: string, min: number, max: number, chart: Pick<Chart, 'getDataList' | 'getVisibleRange'>): AxisRange {
  const range = max - min;
  const plain = { from: min, to: max, range, realFrom: min, realTo: max, realRange: range, displayFrom: min, displayTo: max, displayRange: range };
  if (name === 'logarithm') {
    const log = (v: number) => (v < 0 ? -Math.log10(-v) : Math.log10(v));
    const realFrom = log(min);
    const realTo = log(max);
    return { ...plain, realFrom, realTo, realRange: realTo - realFrom };
  }
  if (name === 'percentage') {
    // Percent from the close of the first visible bar, as the engine's own percentage axis does.
    const base = chart.getDataList()[chart.getVisibleRange().from]?.close;
    if (base === undefined) return plain;
    const pct = (v: number) => (base === 0 ? 0 : ((v - base) / base) * 100);
    const realFrom = pct(min);
    const realTo = pct(max);
    return { ...plain, realFrom, realTo, realRange: realTo - realFrom, displayFrom: realFrom, displayTo: realTo, displayRange: realTo - realFrom };
  }
  return plain;
}

/**
 * The smallest price range the axis shows: one step of the symbol's own price precision.
 * The engine otherwise uses the lowest precision of any indicator on the pane, so one with
 * fewer decimals than the symbol (2 on a coin priced at 0.04) stretched a quiet stretch of
 * bars to a 0.01 minimum and squeezed the candles into a line.
 */
export function priceMinSpan(chart: Pick<Chart, 'getSymbol'>): () => number {
  return () => 10 ** -(chart.getSymbol()?.pricePrecision ?? 2);
}

/**
 * The price axis callbacks, for every overrideYAxis on the price pane. minSpan is not in the
 * override's type, but the engine copies it onto the axis like the rest.
 */
export function priceAxisCallbacks(chart: Pick<Chart, 'getSymbol'>): Pick<YAxisOverride, 'createRange'> {
  return { createRange: createPriceRange, minSpan: priceMinSpan(chart) } as Pick<YAxisOverride, 'createRange'>;
}

/** The price axis's createRange: fit the bars, apply the scale, then the vertical pan. */
export function createPriceRange({ chart, paneId, defaultRange }: AxisCreateRangeParams): AxisRange {
  const name = chart.getYAxes({ paneId })[0]?.name ?? 'normal';
  const extent = visiblePriceExtent(chart, paneId) ?? { min: defaultRange.from, max: defaultRange.to };
  return shiftRange(scaleRange(name, extent.min, extent.max, chart), panOffset(chart));
}
