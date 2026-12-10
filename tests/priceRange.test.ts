import { describe, expect, it } from 'vitest';
import type { AxisRange, Chart } from 'klinecharts';
import { createPriceRange, fitPriceRangeTo, priceAxisCallbacks, scaleRange, setPanOffset, visiblePriceExtent } from '../src/chart/priceRange';

interface FakeIndicator {
  name: string;
  result: Array<Record<string, number> | undefined>;
  figures: Array<{ key: string }>;
}

const bar = (low: number, high: number, close = (low + high) / 2) => ({ timestamp: 0, open: close, high, low, close, volume: 0 });

function fakeChart(opts: { bars: ReturnType<typeof bar>[]; from?: number; to?: number; type?: string; indicators?: FakeIndicator[]; axis?: string }) {
  const { bars, from = 0, to = bars.length, type = 'candle_solid', indicators = [], axis = 'normal' } = opts;
  return {
    getDataList: () => bars,
    getVisibleRange: () => ({ from, to, realFrom: from, realTo: to }),
    getStyles: () => ({ candle: { type, area: { value: 'close' } } }),
    getIndicators: () => indicators,
    getYAxes: () => [{ name: axis }],
  } as unknown as Chart;
}

const defaultRange: AxisRange = { from: 0, to: 1, range: 1, realFrom: 0, realTo: 1, realRange: 1, displayFrom: 0, displayTo: 1, displayRange: 1 };

describe('visiblePriceExtent', () => {
  it('fits the visible bars only, not bars scrolled off screen', () => {
    const chart = fakeChart({ bars: [bar(1, 1000), bar(100, 110), bar(95, 120)], from: 1, to: 3 });
    expect(visiblePriceExtent(chart)).toEqual({ min: 95, max: 120 });
  });

  it('ignores ordinary indicator lines such as a far-off EMA', () => {
    const ema: FakeIndicator = { name: 'EMA', result: [{ ema1: 500 }, { ema1: 501 }], figures: [{ key: 'ema1' }] };
    const chart = fakeChart({ bars: [bar(100, 110), bar(105, 115)], indicators: [ema] });
    expect(visiblePriceExtent(chart)).toEqual({ min: 100, max: 115 });
  });

  it('makes room for indicators registered to widen the range', () => {
    fitPriceRangeTo('TEST_FITTED');
    const line: FakeIndicator = { name: 'TEST_FITTED', result: [{ close: 90 }, { close: 130 }], figures: [{ key: 'close' }] };
    const chart = fakeChart({ bars: [bar(100, 110), bar(105, 115)], indicators: [line] });
    expect(visiblePriceExtent(chart)).toEqual({ min: 90, max: 130 });
  });

  it('uses the close for line and area charts', () => {
    const chart = fakeChart({ bars: [bar(100, 110, 102), bar(105, 115, 108)], type: 'area' });
    expect(visiblePriceExtent(chart)).toEqual({ min: 102, max: 108 });
  });

  it('is null with no bars on screen', () => {
    expect(visiblePriceExtent(fakeChart({ bars: [] }))).toBeNull();
  });
});

describe('scaleRange', () => {
  const chart = fakeChart({ bars: [bar(90, 110, 100)] });

  it('keeps prices as they are on a normal axis', () => {
    const r = scaleRange('normal', 100, 200, chart);
    expect([r.realFrom, r.realTo, r.displayFrom, r.displayTo]).toEqual([100, 200, 100, 200]);
  });

  it('takes the log of the prices on a log axis', () => {
    const r = scaleRange('logarithm', 10, 1000, chart);
    expect([r.from, r.to]).toEqual([10, 1000]);
    expect([r.realFrom, r.realTo]).toEqual([1, 3]);
  });

  it('measures percent from the first visible close', () => {
    const r = scaleRange('percentage', 90, 120, chart);
    expect([r.realFrom, r.realTo]).toEqual([-10, 20]);
    expect([r.displayFrom, r.displayTo]).toEqual([-10, 20]);
  });
});

describe('createPriceRange', () => {
  it('fits the bars and then applies the vertical pan', () => {
    const chart = fakeChart({ bars: [bar(100, 200)] });
    setPanOffset(chart, 0.5);
    const r = createPriceRange({ chart, paneId: 'candle_pane', defaultRange });
    expect([r.from, r.to]).toEqual([150, 250]);
  });

  it('falls back to the engine range with nothing on screen', () => {
    const chart = fakeChart({ bars: [] });
    const r = createPriceRange({ chart, paneId: 'candle_pane', defaultRange });
    expect([r.from, r.to]).toEqual([0, 1]);
  });
});

describe('priceAxisCallbacks', () => {
  it('keeps the smallest range to one step of the symbol precision', () => {
    // A coin at 0.04 with 5 decimals: a 0.002 range must not be stretched to 0.01.
    let pricePrecision: number | undefined = 5;
    const chart = { getSymbol: () => (pricePrecision === undefined ? null : { pricePrecision }) } as unknown as Chart;
    const axis = priceAxisCallbacks(chart) as { createRange: unknown; minSpan: (precision: number) => number };
    expect(axis.createRange).toBe(createPriceRange);
    expect(axis.minSpan(2)).toBeCloseTo(0.00001, 12);
    // It follows the symbol, whatever precision the engine passes in.
    pricePrecision = 8;
    expect(axis.minSpan(2)).toBeCloseTo(1e-8, 14);
    pricePrecision = undefined;
    expect(axis.minSpan(5)).toBeCloseTo(0.01, 12);
  });
});
