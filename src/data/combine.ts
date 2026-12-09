import { TIMEFRAMES, bucketStart, canResample, resampleCandles, type TimeframeId } from './timeframes';
import type { Candle } from './types';

/**
 * Building Kandle timeframes a provider does not serve out of shorter bars it does serve,
 * e.g. 10m bars out of 5m bars. History is combined page by page with `combinePage`; live
 * kline streams go through a `BarCombiner`.
 */

export interface NativeTimeframe {
  /** The provider timeframe to request. */
  native: TimeframeId;
  /** How many native bars make one requested bar. 1 when the provider serves it directly. */
  factor: number;
}

/**
 * The longest timeframe in `available` that bars of `timeframe` can be built from. Throws when
 * there is none, which means the source's list of native timeframes is missing its shortest one.
 */
export function nativeTimeframe(timeframe: TimeframeId, available: readonly TimeframeId[]): NativeTimeframe {
  const target = TIMEFRAMES.find((tf) => tf.id === timeframe)!;
  let best: { id: TimeframeId; ms: number } | undefined;
  for (const id of available) {
    const tf = TIMEFRAMES.find((t) => t.id === id);
    if (!tf || !canResample(id, timeframe)) continue;
    if (!best || tf.ms > best.ms) best = { id, ms: tf.ms };
  }
  if (!best) throw new Error(`No native timeframe to build ${timeframe} bars from`);
  return { native: best.id, factor: Math.round(target.ms / best.ms) };
}

/**
 * Combines one page of native bars (ascending) into `timeframe` bars. When the page may go on
 * further back (`full`, the provider returned as many bars as asked for), the oldest bar is
 * dropped if it does not start on its bucket boundary: it is missing pieces, and the next page
 * brings it whole because that page ends where this one starts.
 */
export function combinePage(natives: readonly Candle[], timeframe: TimeframeId, full: boolean): Candle[] {
  let from = 0;
  if (full && natives.length > 0) {
    const first = bucketStart(timeframe, natives[0].time);
    if (natives[0].time !== first) {
      while (from < natives.length && bucketStart(timeframe, natives[from].time) === first) from++;
    }
  }
  return resampleCandles(natives.slice(from), timeframe);
}

interface SubBar {
  candle: Candle;
  /** Volume when the stream first showed this native bar. */
  firstVolume: number;
  /** False when the seed already holds part of this native bar's volume, so only growth counts. */
  whole: boolean;
}

/**
 * Turns updates of native bars from a kline stream (each one the whole native bar so far) into
 * updates of the longer bar they belong to.
 *
 * The stream starts partway through the current bar. Its earlier native bars are only known
 * through `seed`, the bar already on the chart, so the seed counts as the start of the bar and
 * native bars the stream shows in its first message add only the volume that trades after that.
 * Native bars that start later are counted whole.
 */
export class BarCombiner {
  private bucket = -Infinity;
  private base: Candle | null = null;
  private readonly subs = new Map<number, SubBar>();
  /** Newest native bar time in the first message, while the seed is the base; null before it. */
  private firstBatchEnd: number | null = null;

  constructor(
    private readonly timeframe: TimeframeId,
    seed?: Candle,
  ) {
    if (seed) {
      this.bucket = seed.time;
      this.base = { ...seed };
    }
  }

  /**
   * Folds in the native bars of one stream message (any order). Returns the longer bars that
   * changed, oldest first. Updates for bars older than the current one are ignored.
   */
  push(natives: readonly Candle[]): Candle[] {
    const sorted = [...natives].sort((a, b) => a.time - b.time);
    const inFirstBatch = this.firstBatchEnd === null && this.base !== null;
    const out: Candle[] = [];
    let dirty = false;
    for (const n of sorted) {
      const start = bucketStart(this.timeframe, n.time);
      if (start < this.bucket) continue;
      if (start > this.bucket) {
        if (dirty) out.push(this.current());
        this.bucket = start;
        this.base = null;
        this.subs.clear();
        this.firstBatchEnd = null;
      }
      const known = this.subs.get(n.time);
      if (known) {
        known.candle = { ...n };
      } else {
        const partOfSeed = this.base !== null && (inFirstBatch || (this.firstBatchEnd !== null && n.time <= this.firstBatchEnd));
        this.subs.set(n.time, { candle: { ...n }, firstVolume: n.volume, whole: !partOfSeed });
      }
      dirty = true;
    }
    if (inFirstBatch && this.base !== null && sorted.length > 0) {
      this.firstBatchEnd = sorted[sorted.length - 1].time;
    }
    if (dirty) out.push(this.current());
    return out;
  }

  private current(): Candle {
    const subs = [...this.subs.values()].sort((a, b) => a.candle.time - b.candle.time);
    const base = this.base;
    const first = subs[0]?.candle;
    const last = subs[subs.length - 1]?.candle;
    let high = base?.high ?? -Infinity;
    let low = base?.low ?? Infinity;
    let volume = base?.volume ?? 0;
    for (const s of subs) {
      if (s.candle.high > high) high = s.candle.high;
      if (s.candle.low < low) low = s.candle.low;
      volume += s.whole ? s.candle.volume : Math.max(0, s.candle.volume - s.firstVolume);
    }
    return {
      time: this.bucket,
      open: base?.open ?? first!.open,
      high,
      low,
      close: last?.close ?? base!.close,
      volume,
    };
  }
}

/**
 * Where a stream's native bars go: straight to `onCandle` when the provider serves the timeframe
 * itself, otherwise through a `BarCombiner` seeded with the bar already on the chart.
 */
export function nativeSink(
  timeframe: TimeframeId,
  factor: number,
  seed: Candle | undefined,
  onCandle: (candle: Candle) => void,
): (natives: readonly Candle[]) => void {
  if (factor === 1) return (natives) => natives.forEach((c) => onCandle(c));
  const combiner = new BarCombiner(timeframe, seed);
  return (natives) => combiner.push(natives).forEach((c) => onCandle(c));
}
