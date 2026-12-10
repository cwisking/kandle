/** line.*, label.* and box.*: drawing objects a script creates, changes and deletes. */
import { Drawings, LABEL_STYLES, ScriptBox, ScriptLabel, ScriptLine, type DrawLineStyle, type Extend, type LabelStyle, type TextAlign, type XLoc, type YLoc } from '../drawings';
import type { Runtime } from '../runtime';
import { Color, ScriptArray, isNa, valueToString } from '../values';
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
} as const;

for (const kind of ['line', 'label', 'box'] as const) {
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
  VARIABLES.set(`${kind}.all`, (rt) => new ScriptArray(rt.drawings ? [...pool(rt.drawings).items] : []));
  // line(na), label(x): casts to the handle type.
  fn(kind, ['x'], 1, ([x]) => (x instanceof cls ? x : null));
}
