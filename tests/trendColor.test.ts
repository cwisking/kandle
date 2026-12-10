import { describe, expect, it, vi } from 'vitest';
import { trendOf } from '../src/chart/overlays';

// The engine needs a browser; only the slope rule is under test.
vi.mock('klinecharts', () => ({ registerOverlay: vi.fn() }));

// Screen pixels: y grows downwards.
describe('trendOf', () => {
  it('is up when the right point is higher on screen', () => {
    expect(trendOf({ x: 0, y: 100 }, { x: 100, y: 50 })).toBe('up');
  });

  it('is down when the left point is higher on screen', () => {
    expect(trendOf({ x: 0, y: 50 }, { x: 100, y: 100 })).toBe('down');
  });

  it('reads left to right whichever point was placed first', () => {
    expect(trendOf({ x: 100, y: 50 }, { x: 0, y: 100 })).toBe('up');
    expect(trendOf({ x: 100, y: 100 }, { x: 0, y: 50 })).toBe('down');
  });

  it('is flat when level or within a degree of it', () => {
    expect(trendOf({ x: 0, y: 100 }, { x: 300, y: 100 })).toBe('flat');
    // tan(0.9°) * 300 ≈ 4.7px
    expect(trendOf({ x: 0, y: 100 }, { x: 300, y: 95.3 })).toBe('flat');
    expect(trendOf({ x: 0, y: 100 }, { x: 300, y: 104.7 })).toBe('flat');
  });

  it('is sloped just past a degree', () => {
    // tan(1.2°) * 300 ≈ 6.3px
    expect(trendOf({ x: 0, y: 100 }, { x: 300, y: 93.7 })).toBe('up');
    expect(trendOf({ x: 0, y: 100 }, { x: 300, y: 106.3 })).toBe('down');
  });

  it('treats vertical lines as having no trend', () => {
    expect(trendOf({ x: 50, y: 0 }, { x: 50, y: 200 })).toBe('flat');
  });
});
