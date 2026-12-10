/**
 * Drawing objects a script creates with line.new, label.new and box.new. Unlike plots they
 * are not tied to the bar that made them: a script keeps a handle, moves or deletes the
 * object later, and only the objects still alive when the run ends are drawn. Each kind
 * keeps at most its max_*_count; creating one more deletes the oldest, like the original.
 */
import { CONSTANTS } from './builtins/registry';
import { UdtType, type Color } from './values';

export type XLoc = 'bar_index' | 'bar_time';
export type YLoc = 'price' | 'abovebar' | 'belowbar';
export type Extend = 'none' | 'left' | 'right' | 'both';
export type DrawLineStyle = 'solid' | 'dashed' | 'dotted' | 'arrow_left' | 'arrow_right' | 'arrow_both';

export const LABEL_STYLES = [
  'none',
  'xcross',
  'cross',
  'triangleup',
  'triangledown',
  'flag',
  'circle',
  'arrowup',
  'arrowdown',
  'label_up',
  'label_down',
  'label_left',
  'label_right',
  'label_lower_left',
  'label_lower_right',
  'label_upper_left',
  'label_upper_right',
  'label_center',
  'square',
  'diamond',
  'text_outline',
] as const;
export type LabelStyle = (typeof LABEL_STYLES)[number];

export type TextAlign = 'left' | 'center' | 'right' | 'top' | 'bottom';

export class ScriptLine {
  deleted = false;
  constructor(
    public x1: number,
    public y1: number,
    public x2: number,
    public y2: number,
    public xloc: XLoc,
    public extend: Extend,
    public color: Color | null,
    public style: DrawLineStyle,
    public width: number,
  ) {}
}

export class ScriptLabel {
  deleted = false;
  constructor(
    public x: number,
    public y: number,
    public text: string,
    public xloc: XLoc,
    public yloc: YLoc,
    public color: Color | null,
    public style: LabelStyle,
    public textColor: Color | null,
    /** A size.* name ('tiny', 'small', ...) or a font size in points. */
    public size: string | number,
    public textAlign: TextAlign,
    public tooltip: string,
  ) {}
}

export class ScriptBox {
  deleted = false;
  constructor(
    public left: number,
    public top: number,
    public right: number,
    public bottom: number,
    public xloc: XLoc,
    public borderColor: Color | null,
    public borderWidth: number,
    public borderStyle: DrawLineStyle,
    public extend: Extend,
    public bgColor: Color | null,
    public text: string,
    public textSize: string | number,
    public textColor: Color | null,
    public textHalign: TextAlign,
    public textValign: TextAlign,
  ) {}
}

const intOrNa = (v: unknown): number => (typeof v === 'number' && v === v ? Math.trunc(v) : NaN);
const numOrNa = (v: unknown): number => (typeof v === 'number' ? v : NaN);

/** chart.point: an ordinary object with time, index and price fields, so p.price and p.copy() work. */
export const CHART_POINT = new UdtType('chart.point', [
  { name: 'time', defaultValue: NaN, coerce: intOrNa },
  { name: 'index', defaultValue: NaN, coerce: intOrNa },
  { name: 'price', defaultValue: NaN, coerce: numOrNa },
]);

/** A point of a polyline, copied when the polyline is made. */
export interface PolyPoint {
  time: number;
  index: number;
  price: number;
}

export class ScriptPolyline {
  deleted = false;
  constructor(
    public points: PolyPoint[],
    public curved: boolean,
    public closed: boolean,
    public xloc: XLoc,
    public lineColor: Color | null,
    public fillColor: Color | null,
    public lineStyle: DrawLineStyle,
    public lineWidth: number,
  ) {}
}

/** Fills the space between two lines; drawn only while both lines exist. */
export class ScriptLinefill {
  deleted = false;
  constructor(
    public line1: ScriptLine,
    public line2: ScriptLine,
    public color: Color | null,
  ) {}
}

export type TablePosition = 'top_left' | 'top_center' | 'top_right' | 'middle_left' | 'middle_center' | 'middle_right' | 'bottom_left' | 'bottom_center' | 'bottom_right';
export const TABLE_POSITIONS: readonly TablePosition[] = ['top_left', 'top_center', 'top_right', 'middle_left', 'middle_center', 'middle_right', 'bottom_left', 'bottom_center', 'bottom_right'];

export interface TableCell {
  text: string;
  /** Percent of the pane width or height; 0 fits the text. */
  width: number;
  height: number;
  textColor: Color | null;
  halign: TextAlign;
  valign: TextAlign;
  size: string | number;
  bgColor: Color | null;
  tooltip: string;
}

export class ScriptTable {
  deleted = false;
  /** Cells by row * columns + column; null when empty. */
  cells: Array<TableCell | null>;
  /** Merged ranges: the first cell spans to (endColumn, endRow). */
  merges: Array<{ column: number; row: number; endColumn: number; endRow: number }> = [];
  constructor(
    public position: TablePosition,
    public columns: number,
    public rows: number,
    public bgColor: Color | null,
    public frameColor: Color | null,
    public frameWidth: number,
    public borderColor: Color | null,
    public borderWidth: number,
  ) {
    this.cells = new Array<TableCell | null>(columns * rows).fill(null);
  }
}

export type Drawing = ScriptLine | ScriptLabel | ScriptBox | ScriptPolyline | ScriptLinefill | ScriptTable;
export type DrawingKind = 'line' | 'label' | 'box' | 'polyline' | 'linefill' | 'table';

/** Default and largest number of objects of one kind a script keeps. */
export const DEFAULT_MAX_DRAWINGS = 50;
export const MAX_DRAWINGS = 500;
export const MAX_POLYLINES = 100;
/** Linefills and tables have no count setting; these keep a runaway script in check. */
export const MAX_LINEFILLS = 500;
export const MAX_TABLES = 50;
/** Points one polyline may have, like the original. */
export const MAX_POLYLINE_POINTS = 10_000;
/** Cells one table may have. */
export const MAX_TABLE_CELLS = 10_000;

/** The live objects of one kind, oldest first. */
class Pool<T extends Drawing> {
  readonly items: T[] = [];
  constructor(public max: number) {}

  add(obj: T): T {
    this.items.push(obj);
    while (this.items.length > this.max) {
      const old = this.items.shift()!;
      old.deleted = true;
    }
    return obj;
  }

  remove(obj: T): void {
    if (obj.deleted) return;
    obj.deleted = true;
    const i = this.items.lastIndexOf(obj);
    if (i >= 0) this.items.splice(i, 1);
  }

  clear(): void {
    for (const o of this.items) o.deleted = true;
    this.items.length = 0;
  }
}

export class Drawings {
  readonly lines = new Pool<ScriptLine>(DEFAULT_MAX_DRAWINGS);
  readonly labels = new Pool<ScriptLabel>(DEFAULT_MAX_DRAWINGS);
  readonly boxes = new Pool<ScriptBox>(DEFAULT_MAX_DRAWINGS);
  readonly polylines = new Pool<ScriptPolyline>(DEFAULT_MAX_DRAWINGS);
  readonly linefills = new Pool<ScriptLinefill>(MAX_LINEFILLS);
  readonly tables = new Pool<ScriptTable>(MAX_TABLES);
  /** Set once the script calls any drawing function, so the renderer can skip the rest. */
  used = false;

  reset(): void {
    this.lines.clear();
    this.labels.clear();
    this.boxes.clear();
    this.polylines.clear();
    this.linefills.clear();
    this.tables.clear();
  }

  get count(): number {
    return this.lines.items.length + this.labels.items.length + this.boxes.items.length + this.polylines.items.length + this.linefills.items.length + this.tables.items.length;
  }
}

for (const p of TABLE_POSITIONS) CONSTANTS.set(`position.${p}`, p);
for (const x of ['bar_index', 'bar_time']) CONSTANTS.set(`xloc.${x}`, x);
for (const y of ['price', 'abovebar', 'belowbar']) CONSTANTS.set(`yloc.${y}`, y);
for (const e of ['none', 'left', 'right', 'both']) CONSTANTS.set(`extend.${e}`, e);
for (const s of ['solid', 'dashed', 'dotted', 'arrow_left', 'arrow_right', 'arrow_both']) CONSTANTS.set(`line.style_${s}`, s);
for (const s of LABEL_STYLES) CONSTANTS.set(`label.style_${s}`, s);
for (const a of ['left', 'center', 'right', 'top', 'bottom']) CONSTANTS.set(`text.align_${a}`, a);
for (const w of ['auto', 'none']) CONSTANTS.set(`text.wrap_${w}`, w);
for (const f of ['default', 'monospace']) CONSTANTS.set(`font.family_${f}`, f);
