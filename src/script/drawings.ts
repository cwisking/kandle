/**
 * Drawing objects a script creates with line.new, label.new and box.new. Unlike plots they
 * are not tied to the bar that made them: a script keeps a handle, moves or deletes the
 * object later, and only the objects still alive when the run ends are drawn. Each kind
 * keeps at most its max_*_count; creating one more deletes the oldest, like the original.
 */
import { CONSTANTS } from './builtins/registry';
import type { Color } from './values';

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

export type Drawing = ScriptLine | ScriptLabel | ScriptBox;
export type DrawingKind = 'line' | 'label' | 'box';

/** Default and largest number of objects of one kind a script keeps. */
export const DEFAULT_MAX_DRAWINGS = 50;
export const MAX_DRAWINGS = 500;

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
  /** Set once the script calls any drawing function, so the renderer can skip the rest. */
  used = false;

  reset(): void {
    this.lines.clear();
    this.labels.clear();
    this.boxes.clear();
  }

  get count(): number {
    return this.lines.items.length + this.labels.items.length + this.boxes.items.length;
  }
}

for (const x of ['bar_index', 'bar_time']) CONSTANTS.set(`xloc.${x}`, x);
for (const y of ['price', 'abovebar', 'belowbar']) CONSTANTS.set(`yloc.${y}`, y);
for (const e of ['none', 'left', 'right', 'both']) CONSTANTS.set(`extend.${e}`, e);
for (const s of ['solid', 'dashed', 'dotted', 'arrow_left', 'arrow_right', 'arrow_both']) CONSTANTS.set(`line.style_${s}`, s);
for (const s of LABEL_STYLES) CONSTANTS.set(`label.style_${s}`, s);
for (const a of ['left', 'center', 'right', 'top', 'bottom']) CONSTANTS.set(`text.align_${a}`, a);
for (const w of ['auto', 'none']) CONSTANTS.set(`text.wrap_${w}`, w);
for (const f of ['default', 'monospace']) CONSTANTS.set(`font.family_${f}`, f);
