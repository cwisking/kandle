import { describe, expect, it } from 'vitest';
import { BarCombiner, combinePage, nativeTimeframe } from '../src/data/combine';
import { BinanceSource, binanceInterval } from '../src/data/binance';
import { bybitInterval } from '../src/data/bybit';
import { okxBar } from '../src/data/okx';
import { krakenInterval } from '../src/data/kraken';
import { twelveDataInterval } from '../src/data/twelvedata';
import { TIMEFRAME_IDS, bucketStart } from '../src/data/timeframes';
import type { Candle } from '../src/data/types';
import { binanceRow, fakeFetch, fakeSockets } from './helpers';

const MIN = 60_000;
const DAY = 86_400_000;

const bar = (time: number, o: number, h: number, l: number, c: number, v: number): Candle => ({ time, open: o, high: h, low: l, close: c, volume: v });

describe('new timeframes', () => {
  it('are listed shortest first', () => {
    expect(TIMEFRAME_IDS).toEqual(['1m', '2m', '3m', '5m', '10m', '15m', '45m', '1h', '4h', '1D', '1W']);
  });

  it('start 45m bars on the day boundary', () => {
    const day = Date.UTC(2026, 11, 9);
    expect(bucketStart('45m', day + 44 * MIN)).toBe(day);
    expect(bucketStart('45m', day + 23 * 60 * MIN + 59 * MIN)).toBe(day + 31 * 45 * MIN);
  });
});

describe('nativeTimeframe', () => {
  const binance = ['1m', '3m', '5m', '15m', '1h', '4h', '1D', '1W'] as const;

  it('uses the timeframe itself when the provider has it', () => {
    expect(nativeTimeframe('3m', binance)).toEqual({ native: '3m', factor: 1 });
  });

  it('picks the longest bars that fit evenly', () => {
    expect(nativeTimeframe('2m', binance)).toEqual({ native: '1m', factor: 2 });
    expect(nativeTimeframe('10m', binance)).toEqual({ native: '5m', factor: 2 });
    expect(nativeTimeframe('45m', binance)).toEqual({ native: '15m', factor: 3 });
  });

  it('maps every source to an interval it serves', () => {
    expect(['2m', '3m', '10m', '45m'].map((tf) => binanceInterval(tf as never))).toEqual(['1m', '3m', '5m', '15m']);
    expect(['2m', '3m', '10m', '45m'].map((tf) => bybitInterval(tf as never))).toEqual(['1', '3', '5', '15']);
    expect(['2m', '3m', '10m', '45m'].map((tf) => okxBar(tf as never))).toEqual(['1m', '3m', '5m', '15m']);
    expect(['2m', '3m', '10m', '45m', '1W'].map((tf) => krakenInterval(tf as never))).toEqual([1, 1, 5, 15, 1440]);
    expect(['2m', '3m', '10m', '45m'].map((tf) => twelveDataInterval(tf as never))).toEqual(['1min', '1min', '5min', '45min']);
  });
});

describe('combinePage', () => {
  const fives = (from: number, n: number) => Array.from({ length: n }, (_, i) => bar(from + i * 5 * MIN, i, i + 1, i - 1, i + 0.5, 1));

  it('drops a partial oldest bar when the page may go on', () => {
    const out = combinePage(fives(5 * MIN, 5), '10m', true); // 5, 10, 15, 20, 25
    expect(out.map((c) => c.time)).toEqual([10 * MIN, 20 * MIN]);
    expect(out[0]).toMatchObject({ open: 1, high: 3, low: 0, close: 2.5, volume: 2 });
  });

  it('keeps it at the start of history', () => {
    expect(combinePage(fives(5 * MIN, 3), '10m', false).map((c) => c.time)).toEqual([0, 10 * MIN]);
  });
});

describe('BarCombiner', () => {
  it('builds the bar from native updates without a seed', () => {
    const c = new BarCombiner('10m');
    expect(c.push([bar(0, 10, 11, 9, 10.5, 1)])).toEqual([bar(0, 10, 11, 9, 10.5, 1)]);
    expect(c.push([bar(0, 10, 12, 9, 11, 3)])).toEqual([bar(0, 10, 12, 9, 11, 3)]);
    expect(c.push([bar(5 * MIN, 11, 11.5, 8, 9, 2)])).toEqual([bar(0, 10, 12, 8, 9, 5)]);
    // The next bar starts fresh.
    expect(c.push([bar(10 * MIN, 9, 9, 9, 9, 1)])).toEqual([bar(10 * MIN, 9, 9, 9, 9, 1)]);
  });

  it('counts only new volume of native bars the seed already holds', () => {
    // The chart has the 45m bar so far: three 15m bars, the last one partly traded.
    const seed = bar(0, 100, 110, 95, 105, 30);
    const c = new BarCombiner('45m', seed);
    // The stream's first message is the 30-45 minute bar with 4 traded so far (seed has part of it).
    expect(c.push([bar(30 * MIN, 104, 106, 103, 105, 4)])).toEqual([bar(0, 100, 110, 95, 105, 30)]);
    expect(c.push([bar(30 * MIN, 104, 112, 103, 111, 6)])).toEqual([bar(0, 100, 112, 95, 111, 32)]);
    // Next 45m bar: counted whole.
    expect(c.push([bar(45 * MIN, 111, 111, 110, 110, 5)])).toEqual([bar(45 * MIN, 111, 111, 110, 110, 5)]);
  });

  it('counts native bars that start after the first message in full', () => {
    const seed = bar(0, 100, 101, 99, 100, 10);
    const c = new BarCombiner('10m', seed);
    c.push([bar(0, 100, 101, 99, 100, 7)]);
    expect(c.push([bar(5 * MIN, 100, 103, 100, 102, 4)])).toEqual([bar(0, 100, 103, 99, 102, 14)]);
  });

  it('ignores updates for bars before the current one and replaces a stale seed', () => {
    const c = new BarCombiner('10m', bar(0, 1, 1, 1, 1, 1));
    expect(c.push([bar(20 * MIN, 5, 6, 4, 5, 2)])).toEqual([bar(20 * MIN, 5, 6, 4, 5, 2)]);
    expect(c.push([bar(5 * MIN, 9, 9, 9, 9, 9)])).toEqual([]);
  });
});

describe('BinanceSource with built timeframes', () => {
  it('walks 10m history from 5m bars without gaps, duplicates or partial bars', async () => {
    // 5m bars from 00:05 to 1000 bars later: the first 10m bar would be partial.
    const all = Array.from({ length: 1001 }, (_, i) => (i + 1) * 5 * MIN);
    const { fetch, calls } = fakeFetch((url) => {
      const limit = Number(url.searchParams.get('limit'));
      const end = url.searchParams.has('endTime') ? Number(url.searchParams.get('endTime')) : Infinity;
      return { body: all.filter((t) => t <= end).slice(-limit).map((t) => binanceRow(t)) };
    });
    const source = new BinanceSource({ fetch, restBases: ['https://example.test'] });
    let loaded = await source.fetchCandles('BTCUSDT', '10m', { limit: 150 });
    expect(calls[0].searchParams.get('interval')).toBe('5m');
    expect(calls[0].searchParams.get('limit')).toBe('300');
    for (;;) {
      const older = await source.fetchCandles('BTCUSDT', '10m', { before: loaded[0].time, limit: 150 });
      if (older.length === 0) break;
      loaded = [...older, ...loaded];
    }
    const times = loaded.map((c) => c.time);
    expect(new Set(times).size).toBe(times.length);
    expect(times.every((t) => t % (10 * MIN) === 0)).toBe(true);
    // Every bar except the very first one in history is made of two 5m bars.
    expect(loaded.slice(1).every((c) => c.volume === 25)).toBe(true);
    expect(times[times.length - 1]).toBe(5000 * MIN);
    expect(times[0]).toBe(0);
  });

  it('streams 45m bars from the 15m kline stream', () => {
    const { factory, last } = fakeSockets();
    const got: Candle[] = [];
    const day = 20 * DAY;
    new BinanceSource({ webSocketFactory: factory, wsBase: 'wss://example.test/ws' }).subscribe('BTCUSDT', '45m', (c) => got.push(c), {
      seed: bar(day, 1, 2, 0.5, 1.5, 10),
    });
    expect(last().url).toBe('wss://example.test/ws/btcusdt@kline_15m');
    last().open();
    const kline = (t: number, c: number, v: number) => ({ e: 'kline', k: { t, o: '1', h: String(c), l: '1', c: String(c), v: String(v) } });
    last().receive(kline(day + 15 * MIN, 1.6, 3));
    last().receive(kline(day + 15 * MIN, 1.7, 5));
    last().receive(kline(day + 30 * MIN, 2.5, 1));
    expect(got.map((c) => [c.time, c.close, c.high, c.volume])).toEqual([
      [day, 1.6, 2, 10],
      [day, 1.7, 2, 12],
      [day, 2.5, 2.5, 13],
    ]);
  });
});
