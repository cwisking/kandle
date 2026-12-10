/** line.*, label.* and box.*: drawing objects a script creates, changes and deletes. */
import {
  CHART_POINT,
  Drawings,
  LABEL_STYLES,
  MAX_POLYLINE_POINTS,
  MAX_TABLE_CELLS,
  ScriptBox,
  ScriptLabel,
  ScriptLine,
  ScriptLinefill,
  ScriptPolyline,
  ScriptTable,
  TABLE_POSITIONS,
  type DrawLineStyle,
  type Extend,
  type LabelStyle,
  type PolyPoint,
  type TableCell,
  type TextAlign,
  type XLoc,
  type YLoc,
} from '../drawings';
import type { Runtime } from '../runtime';
import { Color, ScriptArray, ScriptObject, isNa, valueToString } from '../values';
import { BuiltinError, VARIABLES, fn, num } from './registry';

const BLUE = Color.fromHex('#2962ff')!;
const BLACK = Color.fromHex('#000000')!;
const WHITE = Color.fromHex('#ffffff')!;

const XLOCS: readonly XLoc[] = ['bar_index', 'bar_time'];
const YLOCS: readonly YLoc[] = ['price', 'abovebar', 'belowbar'];
const EXTENDS: readonly Extend[] = ['none', 'left', 'right', 'both'];
const LINE_STYLES: readonly DrawLineStyle[] = ['solid', 'dashed', 'dotted', 'arrow_left', 'arrow_right', 'arrow_both'];
const H_ALIGNS: readonly TextAlign[] = ['left', 'center', 'right'];
const V_ALIGNS: readonly TextAlign[] = ['top', 'center', 'bottom'];
const SIZES = ['auto', 'tiny', 'small', 'normal', 'large', 'huge'];

function store(rt: Runtime, name: string): Drawings {
  const d = rt.drawings;
  if (!d) throw new BuiltinError(`${name} cannot be used inside request.security`);
  d.used = true;
  return d;
}

const colorArg = (v: unknown, fallback: Color | null): Color | null => (v === undefined ? fallback : v instanceof Color ? v : null);
const numArg = (v: unknown, fallback: number): number => (v === undefined ? fallback : num(v));
const textArg = (v: unknown, fallback = ''): string => (v === undefined || isNa(v) ? fallback : typeof v === 'string' ? v : valueToString(v));

function choice<T extends string>(v: unknown, options: readonly T[], fallback: T, name: string, param: string): T {
  if (v === undefined || isNa(v)) return fallback;
  if (typeof v === 'string' && (options as readonly string[]).includes(v)) return v as T;
  throw new BuiltinError(`${name}: '${valueToString(v)}' is not a valid ${param}`);
}

function sizeArg(v: unknown, fallback: string | number, name: string): string | number {
  if (v === undefined || isNa(v)) return fallback;
  if (typeof v === 'number') return Math.max(1, Math.min(72, v));
  if (typeof v === 'string' && SIZES.includes(v)) return v;
  throw new BuiltinError(`${name}: '${valueToString(v)}' is not a valid size`);
}

/** The object a setter or getter works on; null for na, which makes setters do nothing. */
function handle<T>(v: unknown, cls: abstract new (...args: never[]) => T, kind: string, name: string): T | null {
  if (v instanceof cls) return v;
  if (isNa(v)) return null;
  throw new BuiltinError(`${name} needs a ${kind}, got ${typeof v === 'object' ? (v?.constructor?.name ?? 'value') : typeof v}`);
}

/** Registers a setter: `kind.set_x(id, ...)` that does nothing on na. */
function setter<T>(kind: string, cls: abstract new (...args: never[]) => T, prop: string, params: string[], apply: (obj: T, args: unknown[], name: string) => void): void {
  const name = `${kind}.${prop}`;
  fn(
    name,
    ['id', ...params],
    1 + params.length,
    ([id, ...rest]) => {
      const obj = handle(id, cls, kind, name);
      if (obj) apply(obj, rest, name);
      return NaN;
    },
    { mutates: true },
  );
}

function getter<T>(kind: string, cls: abstract new (...args: never[]) => T, prop: string, read: (obj: T) => unknown): void {
  const name = `${kind}.${prop}`;
  fn(name, ['id'], 1, ([id]) => {
    const obj = handle(id, cls, kind, name);
    return obj ? read(obj) : NaN;
  });
}

// ------------------------------------------------------------------ line

fn(
  'line.new',
  ['x1', 'y1', 'x2', 'y2', 'xloc', 'extend', 'color', 'style', 'width', 'force_overlay'],
  4,
  ([x1, y1, x2, y2, xloc, extend, color, style, width], _s, rt) => {
    const d = store(rt, 'line.new');
    const n = 'line.new';
    return d.lines.add(
      new ScriptLine(num(x1), num(y1), num(x2), num(y2), choice(xloc, XLOCS, 'bar_index', n, 'xloc'), choice(extend, EXTENDS, 'none', n, 'extend'), colorArg(color, BLUE), choice(style, LINE_STYLES, 'solid', n, 'style'), Math.max(1, numArg(width, 1))),
    );
  },
  { mutates: true },
);

const L = (prop: string, params: string[], apply: (o: ScriptLine, a: unknown[], name: string) => void) => setter('line', ScriptLine, prop, params, apply);
L('set_x1', ['x'], (o, [x]) => void (o.x1 = num(x)));
L('set_y1', ['y'], (o, [y]) => void (o.y1 = num(y)));
L('set_x2', ['x'], (o, [x]) => void (o.x2 = num(x)));
L('set_y2', ['y'], (o, [y]) => void (o.y2 = num(y)));
L('set_xy1', ['x', 'y'], (o, [x, y]) => {
  o.x1 = num(x);
  o.y1 = num(y);
});
L('set_xy2', ['x', 'y'], (o, [x, y]) => {
  o.x2 = num(x);
  o.y2 = num(y);
});
L('set_xloc', ['x1', 'x2', 'xloc'], (o, [x1, x2, xloc], n) => {
  o.x1 = num(x1);
  o.x2 = num(x2);
  o.xloc = choice(xloc, XLOCS, o.xloc, n, 'xloc');
});
L('set_extend', ['extend'], (o, [e], n) => void (o.extend = choice(e, EXTENDS, o.extend, n, 'extend')));
L('set_color', ['color'], (o, [c]) => void (o.color = colorArg(c, null)));
L('set_style', ['style'], (o, [s], n) => void (o.style = choice(s, LINE_STYLES, o.style, n, 'style')));
L('set_width', ['width'], (o, [w]) => void (o.width = Math.max(1, num(w) || 1)));
getter('line', ScriptLine, 'get_x1', (o) => o.x1);
getter('line', ScriptLine, 'get_y1', (o) => o.y1);
getter('line', ScriptLine, 'get_x2', (o) => o.x2);
getter('line', ScriptLine, 'get_y2', (o) => o.y2);
fn('line.get_price', ['id', 'x'], 2, ([id, x]) => {
  const o = handle(id, ScriptLine, 'line', 'line.get_price');
  if (!o) return NaN;
  if (o.xloc !== 'bar_index') throw new BuiltinError('line.get_price works only on lines drawn with xloc.bar_index');
  if (o.x1 === o.x2) return o.y1;
  return o.y1 + ((o.y2 - o.y1) * (num(x) - o.x1)) / (o.x2 - o.x1);
});

// ------------------------------------------------------------------ label

fn(
  'label.new',
  ['x', 'y', 'text', 'xloc', 'yloc', 'color', 'style', 'textcolor', 'size', 'textalign', 'tooltip', 'text_font_family', 'force_overlay', 'text_formatting'],
  2,
  ([x, y, text, xloc, yloc, color, style, textcolor, size, textalign, tooltip], _s, rt) => {
    const d = store(rt, 'label.new');
    const n = 'label.new';
    return d.labels.add(
      new ScriptLabel(
        num(x),
        num(y),
        textArg(text),
        choice(xloc, XLOCS, 'bar_index', n, 'xloc'),
        choice(yloc, YLOCS, 'price', n, 'yloc'),
        colorArg(color, BLUE),
        choice<LabelStyle>(style, LABEL_STYLES, 'label_down', n, 'style'),
        colorArg(textcolor, WHITE),
        sizeArg(size, 'normal', n),
        choice(textalign, H_ALIGNS, 'center', n, 'textalign'),
        textArg(tooltip),
      ),
    );
  },
  { mutates: true },
);

const B = (prop: string, params: string[], apply: (o: ScriptLabel, a: unknown[], name: string) => void) => setter('label', ScriptLabel, prop, params, apply);
B('set_x', ['x'], (o, [x]) => void (o.x = num(x)));
B('set_y', ['y'], (o, [y]) => void (o.y = num(y)));
B('set_xy', ['x', 'y'], (o, [x, y]) => {
  o.x = num(x);
  o.y = num(y);
});
B('set_xloc', ['x', 'xloc'], (o, [x, xloc], n) => {
  o.x = num(x);
  o.xloc = choice(xloc, XLOCS, o.xloc, n, 'xloc');
});
B('set_yloc', ['yloc'], (o, [y], n) => void (o.yloc = choice(y, YLOCS, o.yloc, n, 'yloc')));
B('set_text', ['text'], (o, [t]) => void (o.text = textArg(t)));
B('set_textcolor', ['textcolor'], (o, [c]) => void (o.textColor = colorArg(c, null)));
B('set_color', ['color'], (o, [c]) => void (o.color = colorArg(c, null)));
B('set_style', ['style'], (o, [s], n) => void (o.style = choice<LabelStyle>(s, LABEL_STYLES, o.style, n, 'style')));
B('set_size', ['size'], (o, [s], n) => void (o.size = sizeArg(s, o.size, n)));
B('set_textalign', ['textalign'], (o, [a], n) => void (o.textAlign = choice(a, H_ALIGNS, o.textAlign, n, 'textalign')));
B('set_tooltip', ['tooltip'], (o, [t]) => void (o.tooltip = textArg(t)));
B('set_text_font_family', ['text_font_family'], () => {});
B('set_text_formatting', ['text_formatting'], () => {});
getter('label', ScriptLabel, 'get_x', (o) => o.x);
getter('label', ScriptLabel, 'get_y', (o) => o.y);
getter('label', ScriptLabel, 'get_text', (o) => o.text);

// ------------------------------------------------------------------ box

fn(
  'box.new',
  ['left', 'top', 'right', 'bottom', 'border_color', 'border_width', 'border_style', 'extend', 'xloc', 'bgcolor', 'text', 'text_size', 'text_color', 'text_halign', 'text_valign', 'text_wrap', 'text_font_family', 'force_overlay', 'text_formatting'],
  4,
  ([left, top, right, bottom, borderColor, borderWidth, borderStyle, extend, xloc, bgcolor, text, textSize, textColor, halign, valign], _s, rt) => {
    const d = store(rt, 'box.new');
    const n = 'box.new';
    return d.boxes.add(
      new ScriptBox(
        num(left),
        num(top),
        num(right),
        num(bottom),
        choice(xloc, XLOCS, 'bar_index', n, 'xloc'),
        colorArg(borderColor, BLUE),
        Math.max(0, numArg(borderWidth, 1)),
        choice(borderStyle, LINE_STYLES, 'solid', n, 'border_style'),
        choice(extend, EXTENDS, 'none', n, 'extend'),
        colorArg(bgcolor, BLUE),
        textArg(text),
        sizeArg(textSize, 'auto', n),
        colorArg(textColor, BLACK),
        choice(halign, H_ALIGNS, 'center', n, 'text_halign'),
        choice(valign, V_ALIGNS, 'center', n, 'text_valign'),
      ),
    );
  },
  { mutates: true },
);

const X = (prop: string, params: string[], apply: (o: ScriptBox, a: unknown[], name: string) => void) => setter('box', ScriptBox, prop, params, apply);
X('set_left', ['left'], (o, [v]) => void (o.left = num(v)));
X('set_right', ['right'], (o, [v]) => void (o.right = num(v)));
X('set_top', ['top'], (o, [v]) => void (o.top = num(v)));
X('set_bottom', ['bottom'], (o, [v]) => void (o.bottom = num(v)));
X('set_lefttop', ['left', 'top'], (o, [l, t]) => {
  o.left = num(l);
  o.top = num(t);
});
X('set_rightbottom', ['right', 'bottom'], (o, [r, b]) => {
  o.right = num(r);
  o.bottom = num(b);
});
X('set_xloc', ['left', 'right', 'xloc'], (o, [l, r, xloc], n) => {
  o.left = num(l);
  o.right = num(r);
  o.xloc = choice(xloc, XLOCS, o.xloc, n, 'xloc');
});
X('set_border_color', ['color'], (o, [c]) => void (o.borderColor = colorArg(c, null)));
X('set_border_width', ['width'], (o, [w]) => void (o.borderWidth = Math.max(0, num(w) || 0)));
X('set_border_style', ['style'], (o, [s], n) => void (o.borderStyle = choice(s, LINE_STYLES, o.borderStyle, n, 'style')));
X('set_extend', ['extend'], (o, [e], n) => void (o.extend = choice(e, EXTENDS, o.extend, n, 'extend')));
X('set_bgcolor', ['color'], (o, [c]) => void (o.bgColor = colorArg(c, null)));
X('set_text', ['text'], (o, [t]) => void (o.text = textArg(t)));
X('set_text_color', ['text_color'], (o, [c]) => void (o.textColor = colorArg(c, null)));
X('set_text_size', ['text_size'], (o, [s], n) => void (o.textSize = sizeArg(s, o.textSize, n)));
X('set_text_halign', ['text_halign'], (o, [a], n) => void (o.textHalign = choice(a, H_ALIGNS, o.textHalign, n, 'text_halign')));
X('set_text_valign', ['text_valign'], (o, [a], n) => void (o.textValign = choice(a, V_ALIGNS, o.textValign, n, 'text_valign')));
X('set_text_wrap', ['text_wrap'], () => {});
X('set_text_font_family', ['text_font_family'], () => {});
X('set_text_formatting', ['text_formatting'], () => {});
getter('box', ScriptBox, 'get_left', (o) => o.left);
getter('box', ScriptBox, 'get_right', (o) => o.right);
getter('box', ScriptBox, 'get_top', (o) => o.top);
getter('box', ScriptBox, 'get_bottom', (o) => o.bottom);

// ------------------------------------------------------------------ shared: delete, copy, all, casts

const POOLS = {
  line: { cls: ScriptLine, pool: (d: Drawings) => d.lines },
  label: { cls: ScriptLabel, pool: (d: Drawings) => d.labels },
  box: { cls: ScriptBox, pool: (d: Drawings) => d.boxes },
  polyline: { cls: ScriptPolyline, pool: (d: Drawings) => d.polylines },
  linefill: { cls: ScriptLinefill, pool: (d: Drawings) => d.linefills },
  table: { cls: ScriptTable, pool: (d: Drawings) => d.tables },
} as const;

for (const kind of ['line', 'label', 'box', 'polyline', 'linefill', 'table'] as const) {
  const { cls, pool } = POOLS[kind];
  type T = InstanceType<typeof cls>;
  fn(
    `${kind}.delete`,
    ['id'],
    1,
    ([id], _s, rt) => {
      const obj = handle(id, cls as abstract new (...a: never[]) => T, kind, `${kind}.delete`);
      if (obj) (pool(store(rt, `${kind}.delete`)) as { remove(o: T): void }).remove(obj);
      return NaN;
    },
    { mutates: true },
  );
  // Polylines, linefills and tables have no copy().
  if (kind === 'line' || kind === 'label' || kind === 'box') {
    fn(
      `${kind}.copy`,
      ['id'],
      1,
      ([id], _s, rt) => {
        const obj = handle(id, cls as abstract new (...a: never[]) => T, kind, `${kind}.copy`);
        if (!obj) return null;
        const copy = Object.assign(Object.create(Object.getPrototypeOf(obj)), obj, { deleted: false }) as T;
        return (pool(store(rt, `${kind}.copy`)) as { add(o: T): T }).add(copy);
      },
      { mutates: true },
    );
  }
  VARIABLES.set(`${kind}.all`, (rt) => new ScriptArray(rt.drawings ? [...pool(rt.drawings).items] : []));
  // line(na), label(x): casts to the handle type.
  fn(kind, ['x'], 1, ([x]) => (x instanceof cls ? x : null));
}

// ------------------------------------------------------------------ chart.point

const point = (time: unknown, index: unknown, price: unknown) => new ScriptObject(CHART_POINT, [time, index, price].map((v, i) => CHART_POINT.fields[i].coerce!(v)));
fn('chart.point.from_index', ['index', 'price'], 2, ([index, price]) => point(NaN, index, price));
fn('chart.point.from_time', ['time', 'price'], 2, ([time, price]) => point(time, NaN, price));
fn('chart.point.now', ['price'], 0, ([price], _s, rt) => point(rt.time[rt.bar], rt.bar, price === undefined ? rt.close[rt.bar] : price));

// ------------------------------------------------------------------ polyline

fn(
  'polyline.new',
  ['points', 'curved', 'closed', 'xloc', 'line_color', 'fill_color', 'line_style', 'line_width', 'force_overlay'],
  1,
  ([points, curved, closed, xloc, lineColor, fillColor, lineStyle, lineWidth], _s, rt) => {
    const n = 'polyline.new';
    const d = store(rt, n);
    if (!(points instanceof ScriptArray)) throw new BuiltinError(`${n} needs an array of chart.point`);
    if (points.items.length > MAX_POLYLINE_POINTS) throw new BuiltinError(`${n}: a polyline can have at most ${MAX_POLYLINE_POINTS} points`);
    // The polyline keeps a copy: changing the points later does not move it.
    const pts: PolyPoint[] = [];
    for (const p of points.items) {
      if (isNa(p)) continue;
      if (!(p instanceof ScriptObject) || p.type !== CHART_POINT) throw new BuiltinError(`${n} needs an array of chart.point`);
      pts.push({ time: p.vals[0] as number, index: p.vals[1] as number, price: p.vals[2] as number });
    }
    return d.polylines.add(
      new ScriptPolyline(pts, curved === true, closed === true, choice(xloc, XLOCS, 'bar_index', n, 'xloc'), colorArg(lineColor, BLUE), colorArg(fillColor, null), choice(lineStyle, LINE_STYLES, 'solid', n, 'line_style'), Math.max(1, numArg(lineWidth, 1))),
    );
  },
  { mutates: true },
);

// ------------------------------------------------------------------ linefill

fn(
  'linefill.new',
  ['line1', 'line2', 'color'],
  3,
  ([a, b, color], _s, rt) => {
    const n = 'linefill.new';
    const d = store(rt, n);
    const l1 = handle(a, ScriptLine, 'line', n);
    const l2 = handle(b, ScriptLine, 'line', n);
    if (!l1 || !l2) return null;
    // One linefill per pair of lines: a second call replaces the first.
    for (const f of d.linefills.items) {
      if ((f.line1 === l1 && f.line2 === l2) || (f.line1 === l2 && f.line2 === l1)) {
        f.color = colorArg(color, null);
        return f;
      }
    }
    return d.linefills.add(new ScriptLinefill(l1, l2, colorArg(color, null)));
  },
  { mutates: true },
);
setter('linefill', ScriptLinefill, 'set_color', ['color'], (o, [c]) => void (o.color = colorArg(c, null)));
getter('linefill', ScriptLinefill, 'get_line1', (o) => o.line1);
getter('linefill', ScriptLinefill, 'get_line2', (o) => o.line2);

// ------------------------------------------------------------------ table

function index(v: unknown, size: number, what: string, name: string): number {
  const i = num(v);
  if (!(i >= 0 && i < size)) throw new BuiltinError(`${name}: ${what} ${valueToString(v)} is out of range (the table has ${size} ${what}s)`);
  return Math.floor(i);
}

fn(
  'table.new',
  ['position', 'columns', 'rows', 'bgcolor', 'frame_color', 'frame_width', 'border_color', 'border_width', 'force_overlay'],
  3,
  ([position, columns, rows, bgcolor, frameColor, frameWidth, borderColor, borderWidth], _s, rt) => {
    const n = 'table.new';
    const d = store(rt, n);
    const cols = Math.floor(num(columns));
    const rws = Math.floor(num(rows));
    if (!(cols >= 1) || !(rws >= 1)) throw new BuiltinError(`${n} needs at least one column and one row`);
    if (cols * rws > MAX_TABLE_CELLS) throw new BuiltinError(`${n}: a table can have at most ${MAX_TABLE_CELLS} cells`);
    return d.tables.add(
      new ScriptTable(choice(position, TABLE_POSITIONS, 'top_right', n, 'position'), cols, rws, colorArg(bgcolor, null), colorArg(frameColor, null), Math.max(0, numArg(frameWidth, 0)), colorArg(borderColor, null), Math.max(0, numArg(borderWidth, 0))),
    );
  },
  { mutates: true },
);

const CELL_PARAMS = ['text', 'width', 'height', 'text_color', 'text_halign', 'text_valign', 'text_size', 'bgcolor', 'tooltip', 'text_font_family', 'text_formatting'];
fn(
  'table.cell',
  ['table_id', 'column', 'row', ...CELL_PARAMS],
  3,
  ([id, column, row, text, width, height, textColor, halign, valign, size, bgcolor, tooltip]) => {
    const n = 'table.cell';
    const t = handle(id, ScriptTable, 'table', n);
    if (!t) return NaN;
    const c = index(column, t.columns, 'column', n);
    const r = index(row, t.rows, 'row', n);
    t.cells[r * t.columns + c] = {
      text: textArg(text),
      width: Math.max(0, numArg(width, 0) || 0),
      height: Math.max(0, numArg(height, 0) || 0),
      textColor: colorArg(textColor, BLACK),
      halign: choice(halign, H_ALIGNS, 'center', n, 'text_halign'),
      valign: choice(valign, V_ALIGNS, 'center', n, 'text_valign'),
      size: sizeArg(size, 'normal', n),
      bgColor: colorArg(bgcolor, null),
      tooltip: textArg(tooltip),
    };
    return NaN;
  },
  { mutates: true },
);

/** table.cell_set_x(table_id, column, row, value): changes one property of a cell that exists. */
function cellSetter(prop: string, param: string, apply: (cell: TableCell, v: unknown, name: string) => void): void {
  const name = `table.cell_set_${prop}`;
  fn(
    name,
    ['table_id', 'column', 'row', param],
    4,
    ([id, column, row, v]) => {
      const t = handle(id, ScriptTable, 'table', name);
      if (!t) return NaN;
      const at = index(row, t.rows, 'row', name) * t.columns + index(column, t.columns, 'column', name);
      const cell = (t.cells[at] ??= { text: '', width: 0, height: 0, textColor: BLACK, halign: 'center', valign: 'center', size: 'normal', bgColor: null, tooltip: '' });
      apply(cell, v, name);
      return NaN;
    },
    { mutates: true },
  );
}
cellSetter('text', 'text', (c, v) => void (c.text = textArg(v)));
cellSetter('text_color', 'text_color', (c, v) => void (c.textColor = colorArg(v, null)));
cellSetter('bgcolor', 'bgcolor', (c, v) => void (c.bgColor = colorArg(v, null)));
cellSetter('text_size', 'text_size', (c, v, n) => void (c.size = sizeArg(v, c.size, n)));
cellSetter('text_halign', 'text_halign', (c, v, n) => void (c.halign = choice(v, H_ALIGNS, c.halign, n, 'text_halign')));
cellSetter('text_valign', 'text_valign', (c, v, n) => void (c.valign = choice(v, V_ALIGNS, c.valign, n, 'text_valign')));
cellSetter('width', 'width', (c, v) => void (c.width = Math.max(0, num(v) || 0)));
cellSetter('height', 'height', (c, v) => void (c.height = Math.max(0, num(v) || 0)));
cellSetter('tooltip', 'tooltip', (c, v) => void (c.tooltip = textArg(v)));
cellSetter('text_font_family', 'text_font_family', () => {});
cellSetter('text_formatting', 'text_formatting', () => {});

/** Calls `apply` with the table and the cell range (start_column, start_row) to (end_column, end_row). */
function rangeFn(name: string, required: number, apply: (t: ScriptTable, c0: number, r0: number, c1: number, r1: number) => void): void {
  fn(
    name,
    ['table_id', 'start_column', 'start_row', 'end_column', 'end_row'],
    required,
    ([id, sc, sr, ec, er]) => {
      const t = handle(id, ScriptTable, 'table', name);
      if (!t) return NaN;
      const c0 = index(sc, t.columns, 'column', name);
      const r0 = index(sr, t.rows, 'row', name);
      const c1 = ec === undefined || isNa(ec) ? c0 : index(ec, t.columns, 'column', name);
      const r1 = er === undefined || isNa(er) ? r0 : index(er, t.rows, 'row', name);
      apply(t, Math.min(c0, c1), Math.min(r0, r1), Math.max(c0, c1), Math.max(r0, r1));
      return NaN;
    },
    { mutates: true },
  );
}
rangeFn('table.clear', 3, (t, c0, r0, c1, r1) => {
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) t.cells[r * t.columns + c] = null;
  t.merges = t.merges.filter((m) => m.column > c1 || m.endColumn < c0 || m.row > r1 || m.endRow < r0);
});
rangeFn('table.merge_cells', 5, (t, c0, r0, c1, r1) => {
  t.merges = t.merges.filter((m) => m.column > c1 || m.endColumn < c0 || m.row > r1 || m.endRow < r0);
  t.merges.push({ column: c0, row: r0, endColumn: c1, endRow: r1 });
});

const T = (prop: string, params: string[], apply: (o: ScriptTable, a: unknown[], name: string) => void) => setter('table', ScriptTable, prop, params, apply);
T('set_position', ['position'], (o, [p], n) => void (o.position = choice(p, TABLE_POSITIONS, o.position, n, 'position')));
T('set_bgcolor', ['bgcolor'], (o, [c]) => void (o.bgColor = colorArg(c, null)));
T('set_frame_color', ['frame_color'], (o, [c]) => void (o.frameColor = colorArg(c, null)));
T('set_frame_width', ['frame_width'], (o, [w]) => void (o.frameWidth = Math.max(0, num(w) || 0)));
T('set_border_color', ['border_color'], (o, [c]) => void (o.borderColor = colorArg(c, null)));
T('set_border_width', ['border_width'], (o, [w]) => void (o.borderWidth = Math.max(0, num(w) || 0)));
