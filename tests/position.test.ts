import { describe, expect, it, vi } from 'vitest';
import { positionLabels, positionSide, positionStats, syncRightEdge } from '../src/chart/position';

// The engine needs a browser; only the position maths is under test.
vi.mock('klinecharts', () => ({ registerOverlay: vi.fn() }));

describe('positionStats', () => {
  it('reads a long: target above is reward, stop below is risk', () => {
    const s = positionStats('long', 100, 110, 95);
    expect([s.reward, s.risk, s.ratio]).toEqual([10, 5, 2]);
    expect([s.rewardPct, s.riskPct]).toEqual([10, 5]);
  });

  it('reads a short the other way round', () => {
    const s = positionStats('short', 100, 90, 105);
    expect([s.reward, s.risk, s.ratio]).toEqual([10, 5, 2]);
  });

  it('shows a target on the wrong side as a negative reward', () => {
    expect(positionStats('long', 100, 96, 95).reward).toBe(-4);
  });

  it('has no ratio when the stop is at the entry', () => {
    expect(positionStats('long', 100, 110, 100).ratio).toBeNull();
  });
});

describe('positionLabels', () => {
  it('shows prices, signed distances, percents and the ratio', () => {
    const l = positionLabels(positionStats('long', 50_000, 51_000, 49_500), 2);
    expect(l.target).toBe('Target 51,000.00  +1,000.00 (+2.00%)');
    expect(l.stop).toBe('Stop 49,500.00  -500.00 (-1.00%)');
    expect(l.middle).toBe('Long 50,000.00  R:R 2.00');
  });

  it('names a short and says n/a without a risk', () => {
    expect(positionLabels(positionStats('short', 10, 9, 10), 1).middle).toBe('Short 10.0  R:R n/a');
  });
});

describe('syncRightEdge', () => {
  const points = () => [
    { timestamp: 1, dataIndex: 1, value: 100 },
    { timestamp: 20, dataIndex: 20, value: 110 },
    { timestamp: 20, dataIndex: 20, value: 95 },
  ];

  it('moves the stop edge with the target, and the other way round', () => {
    const a = points();
    a[1].timestamp = 30;
    a[1].dataIndex = 30;
    syncRightEdge(a, 1);
    expect([a[2].timestamp, a[2].dataIndex, a[2].value]).toEqual([30, 30, 95]);

    const b = points();
    b[2].timestamp = 25;
    b[2].dataIndex = 25;
    syncRightEdge(b, 2);
    expect([b[1].timestamp, b[1].dataIndex, b[1].value]).toEqual([25, 25, 110]);
  });

  it('leaves the right edge alone when the entry moves', () => {
    const a = points();
    a[0].timestamp = 5;
    syncRightEdge(a, 0);
    expect([a[1].timestamp, a[2].timestamp]).toEqual([20, 20]);
  });
});

describe('positionSide', () => {
  it('knows the two position tools and nothing else', () => {
    expect(positionSide('longPosition')).toBe('long');
    expect(positionSide('shortPosition')).toBe('short');
    expect(positionSide('segment')).toBeNull();
  });
});
