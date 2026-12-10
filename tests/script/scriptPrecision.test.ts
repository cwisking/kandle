import { describe, expect, it, vi } from 'vitest';
import type { Chart, KLineData } from 'klinecharts';
import { ScriptManager, type ScriptHost } from '../../src/script/manager';
import { symbolContext } from '../../src/script/render';
import { CANDLES } from './fixtures';

vi.mock('klinecharts', () => ({ registerIndicator: vi.fn() }));

/** A chart that keeps each indicator's precision and runs calc on create and on calcParams changes. */
function fakeChart(candles: KLineData[]) {
  const indicators = new Map<string, { calc: (data: KLineData[]) => unknown; precision: number; calcParams: unknown[] }>();
  const chart = {
    getDataList: () => candles,
    createIndicator: (create: { id: string; calc: (data: KLineData[]) => unknown; precision: number }) => {
      const ind = { calc: create.calc, precision: create.precision, calcParams: [] as unknown[] };
      indicators.set(create.id, ind);
      ind.calc(candles);
      return create.id;
    },
    getIndicators: ({ id }: { id: string }) => (indicators.has(id) ? [{ id, paneId: 'candle_pane' }] : []),
    setPaneOptions: () => undefined,
    overrideIndicator: ({ id, calcParams, precision }: { id: string; calcParams?: unknown[]; precision?: number }) => {
      const ind = indicators.get(id);
      if (!ind) return;
      if (precision !== undefined) ind.precision = precision;
      if (calcParams && JSON.stringify(ind.calcParams) !== JSON.stringify(calcParams)) {
        ind.calcParams = calcParams;
        ind.calc(candles);
      }
    },
    removeIndicator: ({ id }: { id: string }) => indicators.delete(id),
  };
  return { chart: chart as unknown as Chart, indicators };
}

describe('price-chart script precision', () => {
  it('follows the symbol after a switch', async () => {
    const { chart, indicators } = fakeChart(CANDLES as KLineData[]);
    let precision = 2;
    const host: ScriptHost = {
      chart: () => chart,
      candlePaneId: 'candle_pane',
      symbol: () => symbolContext('X', 60_000, precision, 'binance'),
      persist: () => undefined,
      toast: () => undefined,
    };
    const manager = new ScriptManager(host);
    const overlay = manager.add('indicator("o", overlay = true)\nplot(close)');
    const pane = manager.add('indicator("p")\nplot(close)');
    if (!overlay.ok || !pane.ok) throw new Error('add failed');
    const ind = () => [...indicators.values()];
    expect(ind()[0].precision).toBe(2);

    // Switch to a coin priced at 0.04: the next run brings the overlay script to 5 decimals.
    precision = 5;
    for (const i of ind()) i.calc(CANDLES as KLineData[]);
    await Promise.resolve();
    expect(ind()[0].precision).toBe(5);
    // A separate pane keeps the precision of its own values.
    expect(ind()[1].precision).not.toBe(5);
  });

  it('keeps a declared precision', async () => {
    const { chart, indicators } = fakeChart(CANDLES as KLineData[]);
    let precision = 2;
    const manager = new ScriptManager({ chart: () => chart, candlePaneId: 'candle_pane', symbol: () => symbolContext('X', 60_000, precision, 'binance'), persist: () => undefined, toast: () => undefined });
    manager.add('indicator("o", overlay = true, precision = 3)\nplot(close)');
    precision = 6;
    for (const i of indicators.values()) i.calc(CANDLES as KLineData[]);
    await Promise.resolve();
    expect([...indicators.values()][0].precision).toBe(3);
  });
});
