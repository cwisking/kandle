import { describe, expect, it, vi } from 'vitest';
import { INDICATORS } from '../../src/chart/indicators';
import { SCRIPT_INDICATORS } from '../../src/script/builtin';
import type { ScriptEngine } from '../../src/script/engine';
import { compile, makeCandles, plotValues, run } from './fixtures';

vi.mock('klinecharts', () => ({ registerIndicator: vi.fn() }));

const source = (name: string) => SCRIPT_INDICATORS.find((d) => d.name === name)!.source;
const labels = (e: ScriptEngine, start: string) => e.drawings!.labels.items.filter((l) => l.text.startsWith(start)).map((l) => l.x);

describe('built-in script indicators', () => {
  it('are indicators, not strategies, titled as listed', () => {
    expect(SCRIPT_INDICATORS.map((d) => d.name)).toEqual(['Structure + Momentum', 'Exhaustion + URSI']);
    for (const d of SCRIPT_INDICATORS) {
      const e = compile(d.source);
      expect(e.isStrategy).toBe(false);
      expect(e.meta).toMatchObject({ title: d.name, shortTitle: d.name, overlay: d.pane === 'main' });
      expect(INDICATORS.some((i) => i.name === d.name)).toBe(false);
    }
  });

  it('flag exhaustion on the same bars', () => {
    const candles = makeCandles(1000, 7);
    const readings = run(source('Structure + Momentum'), candles);
    const exhaustion = run(source('Exhaustion + URSI'), candles);
    const bars = labels(exhaustion, 'Exhaustion');
    expect(bars.length).toBeGreaterThan(5);
    expect(labels(readings, 'BOS ').filter((_, i) => readings.drawings!.labels.items.filter((l) => l.text.startsWith('BOS '))[i].text.includes('exhaustion'))).toEqual(bars);
  });

  it('draws the stop and target of a signal until price reaches one of them', () => {
    const candles = makeCandles(1000, 7);
    const e = run(source('Exhaustion + URSI'), candles);
    const stop = plotValues(e, 0);
    const target = plotValues(e, 1);
    const longs = new Set(labels(e, 'Long'));
    const signals = [...longs, ...labels(e, 'Short')].sort((a, b) => a - b);
    expect(signals.length).toBeGreaterThan(3);
    for (const s of signals) {
      const up = longs.has(s);
      const entry = candles[s].close;
      // The levels start on the bar after the signal.
      const sl = stop[s + 1];
      const tp = target[s + 1];
      if (s + 1 >= candles.length) continue;
      expect(up ? sl < entry : sl > entry).toBe(true);
      expect(tp - entry).toBeCloseTo((entry - sl) * 2, 6);
      let i = s + 1;
      const hit = (c: (typeof candles)[0]) => (up ? c.low <= sl || c.high >= tp : c.high >= sl || c.low <= tp);
      while (i < candles.length && !hit(candles[i])) expect(stop[i++]).toBe(sl);
      if (i + 1 < candles.length) {
        expect(stop[i]).toBe(sl);
        // Gone on the next bar, unless the same bar gave a new signal.
        if (!signals.includes(i)) expect(stop[i + 1]).toBeNaN();
      }
    }
  });
});
