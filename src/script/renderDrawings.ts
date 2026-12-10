/** Draws a script's line, label and box objects on the chart canvas. */
import type { Drawings, DrawLineStyle, Extend, ScriptBox, ScriptLabel, ScriptLine, TextAlign, XLoc } from './drawings';
import type { Color } from './values';

export interface DrawingView {
  ctx: CanvasRenderingContext2D;
  /** Pixel x of a bar index; also works for fractional and future indexes. */
  x: (i: number) => number;
  y: (v: number) => number;
  /** First and last bar index in view. */
  from: number;
  to: number;
  width: number;
  height: number;
  /** Bar times, used for objects placed with xloc.bar_time. */
  time: readonly number[];
  high: readonly number[];
  low: readonly number[];
  count: number;
  /** Price-chart script: abovebar and belowbar labels sit at the bar's high and low. */
  overlay: boolean;
}

const TEXT_SIZES: Record<string, number> = { auto: 11, tiny: 8, small: 10, normal: 12, large: 16, huge: 22 };
const FONT = 'sans-serif';

function fontSize(size: string | number): number {
  // Numeric sizes are in typographic points.
  return typeof size === 'number' ? Math.round(size * 1.333) : (TEXT_SIZES[size] ?? 12);
}

const css = (c: Color | null): string | null => (c && c.a > 0 ? c.css() : null);

/** Bar index (possibly fractional or past the last bar) for a bar_time x. */
function timeToIndex(v: DrawingView, t: number): number {
  const time = v.time;
  const n = v.count;
  if (n === 0) return NaN;
  if (n === 1) return 0;
  if (t <= time[0]) return (t - time[0]) / (time[1] - time[0] || 1);
  if (t >= time[n - 1]) return n - 1 + (t - time[n - 1]) / (time[n - 1] - time[n - 2] || 1);
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (time[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - time[lo]) / (time[hi] - time[lo] || 1);
}

function px(v: DrawingView, x: number, xloc: XLoc): number {
  return v.x(xloc === 'bar_time' ? timeToIndex(v, x) : x);
}

const finite = (...n: number[]) => n.every((x) => Number.isFinite(x));

function setDash(ctx: CanvasRenderingContext2D, style: DrawLineStyle, width: number): void {
  if (style === 'dashed') ctx.setLineDash([Math.max(4, width * 4), Math.max(3, width * 3)]);
  else if (style === 'dotted') ctx.setLineDash([Math.max(1, width), Math.max(2, width * 2)]);
  else ctx.setLineDash([]);
}

function arrowHead(ctx: CanvasRenderingContext2D, fromX: number, fromY: number, tipX: number, tipY: number, width: number): void {
  const angle = Math.atan2(tipY - fromY, tipX - fromX);
  const len = 6 + width * 2;
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - len * Math.cos(angle - 0.45), tipY - len * Math.sin(angle - 0.45));
  ctx.lineTo(tipX - len * Math.cos(angle + 0.45), tipY - len * Math.sin(angle + 0.45));
  ctx.closePath();
  ctx.fill();
}

/** Stretches a segment to the pane edges in the directions `extend` asks for. */
function extendSegment(x1: number, y1: number, x2: number, y2: number, extend: Extend, width: number): [number, number, number, number] {
  if (extend === 'none') return [x1, y1, x2, y2];
  if (x1 === x2) {
    // Vertical: extend to the top and bottom far beyond the pane; the clip trims it.
    const big = 1e5;
    const [top, bottom] = y1 < y2 ? [y1, y2] : [y2, y1];
    return [x1, extend !== 'right' ? top - big : top, x2, extend !== 'left' ? bottom + big : bottom];
  }
  // Order the points left to right so left/right mean screen sides.
  if (x1 > x2) [x1, y1, x2, y2] = [x2, y2, x1, y1];
  const slope = (y2 - y1) / (x2 - x1);
  if (extend === 'left' || extend === 'both') {
    y1 = y1 + slope * (0 - x1);
    x1 = 0;
  }
  if (extend === 'right' || extend === 'both') {
    y2 = y2 + slope * (width - x2);
    x2 = width;
  }
  return [x1, y1, x2, y2];
}

function drawLine(v: DrawingView, l: ScriptLine): void {
  const color = css(l.color);
  if (!color) return;
  const xa = px(v, l.x1, l.xloc);
  const xb = px(v, l.x2, l.xloc);
  const ya = v.y(l.y1);
  const yb = v.y(l.y2);
  if (!finite(xa, xb, ya, yb)) return;
  // Skip lines entirely left or right of the view unless they extend across it.
  if (l.extend === 'none' && Math.max(xa, xb) < -50) return;
  if (l.extend === 'none' && Math.min(xa, xb) > v.width + 50) return;
  const [x1, y1, x2, y2] = extendSegment(xa, ya, xb, yb, l.extend, v.width);
  const { ctx } = v;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = l.width;
  setDash(ctx, l.style, l.width);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
  if (l.style === 'arrow_right' || l.style === 'arrow_both') arrowHead(ctx, xa, ya, xb, yb, l.width);
  if (l.style === 'arrow_left' || l.style === 'arrow_both') arrowHead(ctx, xb, yb, xa, ya, l.width);
}

function drawBox(v: DrawingView, b: ScriptBox): void {
  let x1 = px(v, b.left, b.xloc);
  let x2 = px(v, b.right, b.xloc);
  const ya = v.y(b.top);
  const yb = v.y(b.bottom);
  if (!finite(x1, x2, ya, yb)) return;
  if (x1 > x2) [x1, x2] = [x2, x1];
  if (b.extend === 'left' || b.extend === 'both') x1 = Math.min(x1, -10);
  if (b.extend === 'right' || b.extend === 'both') x2 = Math.max(x2, v.width + 10);
  if (x2 < -10 || x1 > v.width + 10) return;
  const top = Math.min(ya, yb);
  const h = Math.abs(yb - ya);
  const w = x2 - x1;
  const { ctx } = v;
  const bg = css(b.bgColor);
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(x1, top, w, h);
  }
  const border = css(b.borderColor);
  if (border && b.borderWidth > 0) {
    ctx.strokeStyle = border;
    ctx.lineWidth = b.borderWidth;
    setDash(ctx, b.borderStyle, b.borderWidth);
    ctx.strokeRect(x1, top, w, h);
    ctx.setLineDash([]);
  }
  const textColor = css(b.textColor);
  if (b.text && textColor) {
    const size = b.textSize === 'auto' ? Math.max(8, Math.min(14, h / Math.max(1, b.text.split('\n').length) - 4)) : fontSize(b.textSize);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x1, top, w, h);
    ctx.clip();
    drawText(ctx, b.text, size, textColor, alignX(b.textHalign, x1 + 4, x1 + w / 2, x2 - 4), alignY(b.textValign, top + 3, top + h / 2, top + h - 3), b.textHalign, b.textValign);
    ctx.restore();
  }
}

const alignX = (a: TextAlign, left: number, center: number, right: number) => (a === 'left' ? left : a === 'right' ? right : center);
const alignY = (a: TextAlign, top: number, center: number, bottom: number) => (a === 'top' ? top : a === 'bottom' ? bottom : center);

/** Multi-line text anchored at (x, y) by its horizontal and vertical alignment. */
function drawText(ctx: CanvasRenderingContext2D, text: string, size: number, color: string, x: number, y: number, h: TextAlign, vAlign: TextAlign): void {
  const lines = text.split('\n');
  const lh = Math.round(size * 1.25);
  ctx.font = `${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = h === 'left' ? 'left' : h === 'right' ? 'right' : 'center';
  ctx.textBaseline = 'middle';
  const total = lh * lines.length;
  const first = vAlign === 'top' ? y + lh / 2 : vAlign === 'bottom' ? y - total + lh / 2 : y - total / 2 + lh / 2;
  lines.forEach((line, k) => ctx.fillText(line, x, first + k * lh));
}

const SHAPE_STYLES = new Set(['xcross', 'cross', 'triangleup', 'triangledown', 'flag', 'circle', 'arrowup', 'arrowdown', 'square', 'diamond']);

function drawLabel(v: DrawingView, l: ScriptLabel): void {
  const xIndex = l.xloc === 'bar_time' ? timeToIndex(v, l.x) : l.x;
  const x = v.x(xIndex);
  if (!Number.isFinite(x) || x < -300 || x > v.width + 300) return;
  const bar = Math.round(xIndex);
  let y: number;
  if (l.yloc === 'price') y = v.y(l.y);
  else if (l.yloc === 'abovebar') y = v.overlay && bar >= 0 && bar < v.count ? v.y(v.high[bar]) - 4 : 4;
  else y = v.overlay && bar >= 0 && bar < v.count ? v.y(v.low[bar]) + 4 : v.height - 4;
  if (!Number.isFinite(y)) return;
  const { ctx } = v;
  const size = fontSize(l.size);
  const color = css(l.color);
  const textColor = css(l.textColor);
  // Labels placed above a bar point down at it, those below point up, whatever style says.
  let style = l.style;
  if (l.yloc === 'abovebar' && style === 'label_up') style = 'label_down';
  if (l.yloc === 'belowbar' && style === 'label_down') style = 'label_up';

  if (style === 'none' || style === 'text_outline') {
    if (!l.text || !textColor) return;
    if (style === 'text_outline' && color) {
      ctx.font = `${size}px ${FONT}`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      l.text.split('\n').forEach((line, k, all) => ctx.strokeText(line, x, y + (k - (all.length - 1) / 2) * size * 1.25));
    }
    drawText(ctx, l.text, size, textColor, x, y, 'center', 'center');
    return;
  }

  if (SHAPE_STYLES.has(style)) {
    const s = Math.max(6, size);
    const above = l.yloc === 'abovebar' || style === 'triangledown' || style === 'arrowdown';
    const cy = l.yloc === 'abovebar' ? y - s / 2 : l.yloc === 'belowbar' ? y + s / 2 : y;
    if (color) drawMarker(ctx, style, x, cy, s, color);
    if (l.text && textColor) drawText(ctx, l.text, size, textColor, x, above ? cy - s / 2 - 2 : cy + s / 2 + 2, 'center', above ? 'bottom' : 'top');
    return;
  }

  // A text bubble, with a pointer at (x, y) for the directional styles.
  ctx.font = `${size}px ${FONT}`;
  const lines = l.text ? l.text.split('\n') : [''];
  const lh = Math.round(size * 1.25);
  const padX = 6;
  const padY = 4;
  const w = Math.max(l.text ? 0 : 10, ...lines.map((t) => ctx.measureText(t).width)) + padX * 2;
  const h = lh * lines.length + padY * 2;
  const p = 6;
  let bx: number;
  let by: number;
  switch (style) {
    case 'label_up':
      [bx, by] = [x - w / 2, y + p];
      break;
    case 'label_left':
      [bx, by] = [x + p, y - h / 2];
      break;
    case 'label_right':
      [bx, by] = [x - p - w, y - h / 2];
      break;
    case 'label_center':
      [bx, by] = [x - w / 2, y - h / 2];
      break;
    case 'label_lower_left':
      [bx, by] = [x, y - h];
      break;
    case 'label_lower_right':
      [bx, by] = [x - w, y - h];
      break;
    case 'label_upper_left':
      [bx, by] = [x, y];
      break;
    case 'label_upper_right':
      [bx, by] = [x - w, y];
      break;
    default:
      // label_down
      [bx, by] = [x - w / 2, y - p - h];
  }
  if (color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, h, 3);
    ctx.fill();
    ctx.beginPath();
    if (style === 'label_down') pointer(ctx, x - 5, by + h, x + 5, by + h, x, y);
    else if (style === 'label_up') pointer(ctx, x - 5, by, x + 5, by, x, y);
    else if (style === 'label_left') pointer(ctx, bx, y - 5, bx, y + 5, x, y);
    else if (style === 'label_right') pointer(ctx, bx + w, y - 5, bx + w, y + 5, x, y);
    ctx.fill();
  }
  if (l.text && textColor) {
    const tx = l.textAlign === 'left' ? bx + padX : l.textAlign === 'right' ? bx + w - padX : bx + w / 2;
    drawText(ctx, l.text, size, textColor, tx, by + h / 2, l.textAlign, 'center');
  }
}

function pointer(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, tx: number, ty: number): void {
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.lineTo(tx, ty);
  ctx.closePath();
}

function drawMarker(ctx: CanvasRenderingContext2D, style: string, x: number, y: number, size: number, color: string): void {
  const h = size / 2;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, size / 7);
  ctx.beginPath();
  switch (style) {
    case 'circle':
      ctx.arc(x, y, h, 0, Math.PI * 2);
      ctx.fill();
      return;
    case 'square':
      ctx.fillRect(x - h, y - h, size, size);
      return;
    case 'diamond':
      ctx.moveTo(x, y - h);
      ctx.lineTo(x + h, y);
      ctx.lineTo(x, y + h);
      ctx.lineTo(x - h, y);
      ctx.fill();
      return;
    case 'triangleup':
    case 'arrowup':
      ctx.moveTo(x, y - h);
      ctx.lineTo(x + h, y + h);
      ctx.lineTo(x - h, y + h);
      ctx.fill();
      return;
    case 'triangledown':
    case 'arrowdown':
      ctx.moveTo(x, y + h);
      ctx.lineTo(x + h, y - h);
      ctx.lineTo(x - h, y - h);
      ctx.fill();
      return;
    case 'flag':
      ctx.moveTo(x - h, y + h);
      ctx.lineTo(x - h, y - h);
      ctx.lineTo(x + h, y - h / 3);
      ctx.lineTo(x - h, y + h / 3);
      ctx.fill();
      return;
    case 'cross':
      ctx.moveTo(x - h, y);
      ctx.lineTo(x + h, y);
      ctx.moveTo(x, y - h);
      ctx.lineTo(x, y + h);
      ctx.stroke();
      return;
    default:
      ctx.moveTo(x - h, y - h);
      ctx.lineTo(x + h, y + h);
      ctx.moveTo(x + h, y - h);
      ctx.lineTo(x - h, y + h);
      ctx.stroke();
  }
}

/** Boxes first, then lines, then labels on top, each in the order the script made them. */
export function drawDrawings(v: DrawingView, d: Drawings): void {
  if (d.count === 0) return;
  const { ctx } = v;
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  for (const b of d.boxes.items) drawBox(v, b);
  for (const l of d.lines.items) drawLine(v, l);
  for (const l of d.labels.items) drawLabel(v, l);
  ctx.restore();
}
