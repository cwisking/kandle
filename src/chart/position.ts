/**
 * Long and short position tools: an entry with a target and a stop, drawn as a green profit
 * zone and a red risk zone with their prices, distances and the reward to risk ratio.
 *
 * A position is three points, so it saves and shares like any other drawing:
 *   0  entry: the left edge and the entry price
 *   1  target: the right edge and the target price
 *   2  stop: the right edge and the stop price
 * Target and stop always share the right edge. One click places a default position, which
 * the handles then adjust.
 */
import { registerOverlay, type Chart, type OverlayFigure, type Point } from 'klinecharts';

export const LONG_POSITION = 'longPosition';
export const SHORT_POSITION = 'shortPosition';

export type Side = 'long' | 'short';

export function positionSide(overlayName: string): Side | null {
  return overlayName === LONG_POSITION ? 'long' : overlayName === SHORT_POSITION ? 'short' : null;
}

/** Size of a freshly placed position: bars wide, and pixels to the target and to the stop. */
export const DEFAULT_SIZE = { bars: 20, targetPx: 80, stopPx: 40 };

const PROFIT_FILL = 'rgba(34, 171, 148, 0.22)';
const PROFIT_TEXT = '#22ab94';
const LOSS_FILL = 'rgba(242, 54, 69, 0.22)';
const LOSS_TEXT = '#f23645';
const ENTRY_LINE = '#8a929e';

export interface PositionStats {
  side: Side;
  entry: number;
  target: number;
  stop: number;
  /** Price distance and percent of entry, signed so a gain is positive. */
  reward: number;
  rewardPct: number;
  risk: number;
  riskPct: number;
  /** Reward over risk, or null when the stop is at the entry. */
  ratio: number | null;
}

/** Gains and losses of a position, as the side reads them. */
export function positionStats(side: Side, entry: number, target: number, stop: number): PositionStats {
  const dir = side === 'long' ? 1 : -1;
  const reward = (target - entry) * dir;
  const risk = (entry - stop) * dir;
  const pct = (d: number) => (entry === 0 ? 0 : (d / entry) * 100);
  return {
    side,
    entry,
    target,
    stop,
    reward,
    rewardPct: pct(reward),
    risk,
    riskPct: pct(risk),
    ratio: risk === 0 ? null : reward / risk,
  };
}

/** Keeps target and stop on the same right edge when either handle moves. */
export function syncRightEdge(points: Array<Partial<Point>>, moved: number): void {
  if (points.length < 3 || (moved !== 1 && moved !== 2)) return;
  const from = points[moved];
  const to = points[moved === 1 ? 2 : 1];
  if (!from || !to) return;
  to.timestamp = from.timestamp;
  to.dataIndex = from.dataIndex;
}

const fmt = (v: number, precision: number) =>
  v.toLocaleString('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision });

const signed = (v: number, precision: number) => `${v >= 0 ? '+' : '-'}${fmt(Math.abs(v), precision)}`;

/** The label texts for the target, the stop and the middle. */
export function positionLabels(s: PositionStats, precision: number): { target: string; stop: string; middle: string } {
  const ratio = s.ratio === null ? 'n/a' : s.ratio.toFixed(2);
  return {
    target: `Target ${fmt(s.target, precision)}  ${signed(s.reward, precision)} (${signed(s.rewardPct, 2)}%)`,
    stop: `Stop ${fmt(s.stop, precision)}  ${signed(-s.risk, precision)} (${signed(-s.riskPct, 2)}%)`,
    middle: `${s.side === 'long' ? 'Long' : 'Short'} ${fmt(s.entry, precision)}  R:R ${ratio}`,
  };
}

interface XY {
  x: number;
  y: number;
}

/** Pixel corners of a default position placed at the entry, before or after the click. */
function defaultCorners(side: Side, entry: XY, barSpace: number): { target: XY; stop: XY } {
  const right = entry.x + DEFAULT_SIZE.bars * barSpace;
  const up = side === 'long' ? -1 : 1;
  return {
    target: { x: right, y: entry.y + up * DEFAULT_SIZE.targetPx },
    stop: { x: right, y: entry.y - up * DEFAULT_SIZE.stopPx },
  };
}

/**
 * The three points of a default position at a placed entry, or null when the chart cannot
 * convert pixels yet. Call once the one-click drawing has finished.
 */
export function defaultPositionPoints(chart: Chart, side: Side, entry: Partial<Point>, paneId: string): Array<Partial<Point>> | null {
  const px = chart.convertToPixel(entry, { paneId }) as Partial<XY>;
  if (typeof px.x !== 'number' || typeof px.y !== 'number') return null;
  const { target, stop } = defaultCorners(side, { x: px.x, y: px.y }, chart.getBarSpace().bar);
  const [t, s] = chart.convertFromPixel([target, stop], { paneId }) as Array<Partial<Point>>;
  if (typeof t?.value !== 'number' || typeof s?.value !== 'number' || typeof t.timestamp !== 'number') return null;
  const edge = { timestamp: t.timestamp, dataIndex: t.dataIndex };
  return [entry, { ...edge, value: t.value }, { ...edge, value: s.value }];
}

function zone(left: number, right: number, y1: number, y2: number, fill: string): OverlayFigure {
  return {
    type: 'rect',
    attrs: { x: left, y: Math.min(y1, y2), width: right - left, height: Math.abs(y2 - y1) },
    styles: { style: 'fill', color: fill },
  };
}

function label(x: number, y: number, text: string, color: string, baseline: 'top' | 'bottom' | 'middle'): OverlayFigure {
  return {
    type: 'text',
    ignoreEvent: true,
    attrs: { x, y, text, align: 'center', baseline },
    styles: { color: '#ffffff', size: 11, backgroundColor: color, borderRadius: 3, paddingLeft: 6, paddingRight: 6, paddingTop: 3, paddingBottom: 3 },
  };
}

function registerPosition(name: string, side: Side): void {
  registerOverlay({
    name,
    // One click places it; the other two points come from defaultPositionPoints.
    totalStep: 2,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    performEventPressedMove: ({ points, performPointIndex }) => syncRightEdge(points, performPointIndex),
    createPointFigures: ({ chart, overlay, coordinates }): OverlayFigure[] => {
      if (coordinates.length === 0) return [];
      const entry = coordinates[0];
      // While placing, show the default box under the cursor.
      const corners =
        coordinates.length >= 3 ? { target: coordinates[1], stop: coordinates[2] } : defaultCorners(side, entry, chart.getBarSpace().bar);
      const left = Math.min(entry.x, corners.target.x);
      const right = Math.max(entry.x, corners.target.x);
      const figures: OverlayFigure[] = [
        zone(left, right, entry.y, corners.target.y, PROFIT_FILL),
        zone(left, right, entry.y, corners.stop.y, LOSS_FILL),
        { type: 'line', attrs: { coordinates: [{ x: left, y: entry.y }, { x: right, y: entry.y }] }, styles: { color: ENTRY_LINE, size: 1 } },
      ];
      const [e, t, s] = overlay.points;
      if (coordinates.length >= 3 && typeof e?.value === 'number' && typeof t?.value === 'number' && typeof s?.value === 'number') {
        const precision = chart.getSymbol()?.pricePrecision ?? 2;
        const text = positionLabels(positionStats(side, e.value, t.value, s.value), precision);
        const mid = (left + right) / 2;
        const targetAbove = corners.target.y <= entry.y;
        figures.push(
          label(mid, corners.target.y + (targetAbove ? -4 : 4), text.target, PROFIT_TEXT, targetAbove ? 'bottom' : 'top'),
          label(mid, corners.stop.y + (targetAbove ? 4 : -4), text.stop, LOSS_TEXT, targetAbove ? 'top' : 'bottom'),
          label(mid, entry.y, text.middle, ENTRY_LINE, 'middle'),
        );
      }
      return figures;
    },
  });
}

let registered = false;

/** Registers the long and short position overlays. Safe to call more than once. */
export function registerPositionOverlays(): void {
  if (registered) return;
  registered = true;
  registerPosition(LONG_POSITION, 'long');
  registerPosition(SHORT_POSITION, 'short');
}
