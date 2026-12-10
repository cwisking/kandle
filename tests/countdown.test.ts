import { describe, expect, it } from 'vitest';
import { countdownText, formatCountdown, periodMs } from '../src/chart/countdown';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('formatCountdown', () => {
  it('shows minutes and seconds under an hour', () => {
    expect(formatCountdown(42_000)).toBe('0:42');
    expect(formatCountdown(4 * MIN + 5_000)).toBe('4:05');
    expect(formatCountdown(59 * MIN + 59_000)).toBe('59:59');
  });

  it('adds hours from an hour up, and days from a day up', () => {
    expect(formatCountdown(3 * HOUR + 2 * MIN + 9_000)).toBe('03:02:09');
    expect(formatCountdown(3 * DAY + 4 * HOUR + 12 * MIN + 9_000)).toBe('3d 04:12:09');
  });

  it('rounds part seconds up, so it reaches 0:00 only at the close', () => {
    expect(formatCountdown(1)).toBe('0:01');
    expect(formatCountdown(0)).toBe('0:00');
  });
});

describe('periodMs', () => {
  it('gives the bar length for fixed periods', () => {
    expect(periodMs({ type: 'minute', span: 15 })).toBe(15 * MIN);
    expect(periodMs({ type: 'hour', span: 4 })).toBe(4 * HOUR);
    expect(periodMs({ type: 'week', span: 1 })).toBe(7 * DAY);
  });

  it('is null for periods without a fixed length', () => {
    expect(periodMs({ type: 'month', span: 1 })).toBeNull();
    expect(periodMs(null)).toBeNull();
  });
});

describe('countdownText', () => {
  const start = Date.UTC(2026, 11, 10, 16, 0);

  it('counts down to the end of the current bar', () => {
    expect(countdownText(start, { type: 'hour', span: 1 }, start + 20 * MIN)).toBe('40:00');
    expect(countdownText(start, { type: 'hour', span: 4 }, start + HOUR + 30_000)).toBe('02:59:30');
  });

  it('is empty once the bar has closed, as in replay or a quiet market', () => {
    expect(countdownText(start, { type: 'minute', span: 5 }, start + 5 * MIN)).toBe('');
    expect(countdownText(start, { type: 'minute', span: 5 }, start + DAY)).toBe('');
  });

  it('is empty for a bar that has not opened yet or a period without a fixed length', () => {
    expect(countdownText(start, { type: 'hour', span: 1 }, start - MIN)).toBe('');
    expect(countdownText(start, { type: 'month', span: 1 }, start)).toBe('');
  });
});
