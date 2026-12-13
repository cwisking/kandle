import { describe, expect, it, vi } from 'vitest';
import { INDICATORS } from '../../src/chart/indicators';
import { SCRIPT_INDICATORS } from '../../src/script/builtin';
import { compile, makeCandles, plotValues, run } from './fixtures';

vi.mock('klinecharts', () => ({ registerIndicator: vi.fn() }));

const source = (name: string) => SCRIPT_INDICATORS.find((d) => d.name === name)!.source;

describe('built-in script indicators', () => {
  it('are indicators, not strategies, titled as listed', () => {
    expect(SCRIPT_INDICATORS.map((d) => d.name)).toEqual(['Structure + Momentum', 'Zone Retest Oscillator', 'All-in-One Toolkit']);
    for (const d of SCRIPT_INDICATORS) {
      const e = compile(d.source);
      expect(e.isStrategy).toBe(false);
      expect(e.meta).toMatchObject({ title: d.name, overlay: d.pane === 'main' });
      expect(INDICATORS.some((i) => i.name === d.name)).toBe(false);
    }
  });

  it('Structure + Momentum labels breaks', () => {
    const texts = run(source('Structure + Momentum'), makeCandles(1000, 7)).drawings!.labels.items.map((l) => l.text);
    expect(texts).toContain('BOS');
    expect(texts).toContain('CHoCH');
    expect(texts.some((t) => t.includes('exhaustion warning'))).toBe(true);
  });

  it('Zone Retest Oscillator plots its lines and marks confirmed retests', () => {
    const e = run(source('Zone Retest Oscillator'), makeCandles(1000, 7));
    const last = (title: string) => plotValues(e, e.outputs.plots.findIndex((p) => p.title === title)).at(-1);
    for (const title of ['wt1', 'wt2', 'Ultimate RSI', 'URSI signal']) expect(last(title)).toEqual(expect.any(Number));
    expect(last('wt1')).not.toBeNaN();
    expect(Math.abs(last('Ultimate RSI')!)).toBeLessThanOrEqual(60);
    expect(e.drawings!.lines.items.length).toBeGreaterThan(0);
  });

  it('All-in-One Toolkit draws signals, trades, structure, the profile and the dashboard', () => {
    const e = run(source('All-in-One Toolkit'), makeCandles(3000, 7));
    const texts = e.drawings!.labels.items.map((l) => l.text);
    for (const text of ['Strong', 'B', 'S', 'BOS', 'CHoCH', 'Pattern Break']) expect(texts).toContain(text);
    expect(texts.some((t) => t.startsWith('Exit '))).toBe(true);
    expect(e.drawings!.boxes.items.some((b) => b.text === 'Money Flow POC')).toBe(true);
    expect(e.drawings!.tables.items).toHaveLength(1);
    expect(e.outputs.barColors[0].colors.some(Boolean)).toBe(true);
  });
});
