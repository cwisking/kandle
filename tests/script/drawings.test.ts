import { describe, expect, it } from 'vitest';
import { compileScript, type ScriptEngine } from '../../src/script/engine';
import { drawDrawings, type DrawingView } from '../../src/script/renderDrawings';
import { CANDLES, plotValues, run } from './fixtures';

const n = CANDLES.length;

function engineOf(src: string, decl = 'indicator("t", overlay = true)'): ScriptEngine {
  const r = compileScript(`${decl}\n${src}`);
  if (!r.ok) throw new Error(r.error.format());
  const res = r.engine.run(CANDLES);
  if (res.error) throw new Error(res.error.format());
  return r.engine;
}

function last(src: string, plot = 0): number {
  return plotValues(run(`indicator("t")\n${src}`), plot)[n - 1];
}

function errorOf(src: string): string {
  const r = compileScript(`indicator("t")\n${src}`);
  if (!r.ok) return r.error.format();
  const res = r.engine.run(CANDLES);
  if (res.error) return res.error.format();
  throw new Error('expected an error');
}

describe('line, label and box objects', () => {
  it('creates a line and moves it with setters', () => {
    const e = engineOf(`var line l = line.new(0, close, 1, close, color = color.red, width = 2)
l.set_x2(bar_index)
l.set_y2(close)
line.set_style(l, line.style_dashed)
l.set_extend(extend.right)`);
    const lines = e.drawings!.lines.items;
    expect(lines).toHaveLength(1);
    const l = lines[0];
    expect(l.x1).toBe(0);
    expect(l.y1).toBe(CANDLES[0].close);
    expect(l.x2).toBe(n - 1);
    expect(l.y2).toBe(CANDLES[n - 1].close);
    expect(l.style).toBe('dashed');
    expect(l.extend).toBe('right');
    expect(l.width).toBe(2);
    expect(l.color!.hex()).toBe('#ff5252');
  });

  it('keeps only the newest max_lines_count objects and deletes the oldest', () => {
    const e = engineOf(`line.new(bar_index, low, bar_index, high)
label.new(bar_index, high, str.tostring(bar_index))`, 'indicator("t", overlay = true, max_lines_count = 5)');
    const d = e.drawings!;
    expect(d.lines.items.map((l) => l.x1)).toEqual([n - 5, n - 4, n - 3, n - 2, n - 1]);
    // Labels keep the default of 50.
    expect(d.labels.items).toHaveLength(50);
    expect(d.labels.items[49].text).toBe(String(n - 1));
  });

  it('caps the count at 500', () => {
    const e = engineOf('line.new(bar_index, low, bar_index, high)', 'indicator("t", overlay = true, max_lines_count = 5000)');
    expect(e.drawings!.lines.items).toHaveLength(Math.min(500, n));
  });

  it('deletes objects, and deleting na or twice does nothing', () => {
    const e = engineOf(`var line keep = na
l = line.new(bar_index, low, bar_index, high)
if bar_index % 2 == 0
    l.delete()
    line.delete(l)
line.delete(na)
var label lb = na
label.delete(lb)
lb := label.new(bar_index, high, "x")`);
    const d = e.drawings!;
    expect(d.lines.items.every((l) => l.x1 % 2 === 1)).toBe(true);
    expect(d.labels.items).toHaveLength(1);
    expect(d.labels.items[0].x).toBe(n - 1);
  });

  it('setters on na do nothing and getters return na', () => {
    expect(last(`line l = na
l.set_x1(5)
label.set_text(na, "a")
plot(na(l.get_x1()) ? 1 : 0)`)).toBe(1);
  });

  it('reads values back with getters', () => {
    expect(last(`l = line.new(10, 100, 20, 200)
plot(l.get_x1() + l.get_y2())`)).toBe(210);
    expect(last(`l = line.new(10, 100, 20, 200)
plot(l.get_price(15))`)).toBe(150);
    expect(last(`b = box.new(1, 50, 4, 20)
b.set_right(9)
plot(b.get_right() * 100 + b.get_top() - b.get_bottom())`)).toBe(930);
    expect(last(`lb = label.new(3, 7, "hi")
lb.set_xy(4, 8)
plot(lb.get_x() + lb.get_y() + str.length(lb.get_text()))`)).toBe(14);
  });

  it('keeps handles in arrays and UDT fields', () => {
    const e = engineOf(`type Zone
    box b
    label tag
var zones = array.new<Zone>()
if bar_index % 50 == 0
    zones.push(Zone.new(box.new(bar_index, high, bar_index + 5, low), label.new(bar_index, high, "z")))
for z in zones
    z.b.set_right(bar_index)
if zones.size() > 3
    old = zones.shift()
    old.b.delete()
    old.tag.delete()`);
    const d = e.drawings!;
    expect(d.boxes.items).toHaveLength(3);
    expect(d.labels.items).toHaveLength(3);
    expect(d.boxes.items.every((b) => b.right === n - 1)).toBe(true);
  });

  it('copies objects and lists them with line.all', () => {
    expect(last(`if barstate.islast
    a = line.new(0, 1, 2, 3)
    b = a.copy()
    b.set_x1(9)
plot(line.all.size() * 100 + (line.all.size() > 0 ? line.all.get(1).get_x1() : 0))`)).toBe(209);
  });

  it('creates boxes and labels with their settings', () => {
    const e = engineOf(`if barstate.islast
    box.new(0, 10, 5, 0, border_color = color.green, bgcolor = color.new(color.green, 80), text = "zone", text_halign = text.align_left)
    label.new(bar_index, high, "top", yloc = yloc.abovebar, style = label.style_label_down, size = size.small, textcolor = color.black)`);
    const b = e.drawings!.boxes.items[0];
    expect(b.text).toBe('zone');
    expect(b.textHalign).toBe('left');
    expect(b.bgColor!.transparency).toBe(80);
    const l = e.drawings!.labels.items[0];
    expect(l.yloc).toBe('abovebar');
    expect(l.style).toBe('label_down');
    expect(l.size).toBe('small');
  });

  it('casts na to a handle type', () => {
    expect(last(`var line l = line(na)
var b = box(na)
plot(na(l) and na(b) ? 1 : 0)`)).toBe(1);
  });

  it('clears drawings on a full rerun', () => {
    const r = compileScript('indicator("t")\nline.new(bar_index, low, bar_index, high)');
    if (!r.ok) throw new Error(r.error.format());
    r.engine.run(CANDLES);
    r.engine.run(CANDLES);
    expect(r.engine.drawings!.lines.items).toHaveLength(50);
    expect(r.engine.drawings!.lines.items[0].x1).toBe(n - 50);
  });

  it('reports bad arguments', () => {
    expect(errorOf('line.new(0, 1, 2, 3, style = "wavy")')).toMatch(/line\.new: 'wavy' is not a valid style/);
    expect(errorOf('line.set_x1(close, 3)')).toMatch(/line\.set_x1 needs a line/);
  });

  it('cannot draw inside request.security', () => {
    expect(errorOf('x = request.security(syminfo.tickerid, "1D", line.new(0, 1, 2, 3).get_x1())')).toMatch(/cannot be used inside request\.security/);
  });
});

describe('drawing renderer', () => {
  function recorder() {
    const calls: string[] = [];
    const ctx = new Proxy(
      {},
      {
        get: (_t, prop) => {
          if (prop === 'measureText') return (s: string) => ({ width: s.length * 6 });
          return (...args: unknown[]) => calls.push(`${String(prop)}(${args.map((a) => (typeof a === 'number' ? Math.round(a) : a)).join(',')})`);
        },
        set: () => true,
      },
    ) as unknown as CanvasRenderingContext2D;
    return { ctx, calls };
  }

  it('draws boxes, lines and labels', () => {
    const e = engineOf(`if barstate.islast
    box.new(bar_index - 10, high, bar_index, low)
    line.new(bar_index - 10, low, bar_index, high, extend = extend.both)
    label.new(bar_index, high, "a\\nb")
    label.new(time, low, "t", xloc = xloc.bar_time, style = label.style_triangleup)`);
    const { ctx, calls } = recorder();
    const b = e.bars;
    const view: DrawingView = {
      ctx,
      x: (i) => i * 5,
      y: (v) => 1000 - v,
      from: 0,
      to: n - 1,
      width: n * 5,
      height: 1000,
      time: b.time,
      high: b.high,
      low: b.low,
      count: n,
      overlay: true,
    };
    drawDrawings(view, e.drawings!);
    expect(calls.some((c) => c.startsWith('fillRect('))).toBe(true);
    // The extended line runs from the left edge to the right edge.
    expect(calls.some((c) => c.startsWith('moveTo(0,'))).toBe(true);
    expect(calls.some((c) => c.startsWith(`lineTo(${n * 5},`))).toBe(true);
    expect(calls.filter((c) => c.startsWith('fillText(')).map((c) => c.split(',')[0])).toEqual(['fillText(a', 'fillText(b', 'fillText(t']);
    // The bar_time label's triangle sits on the last bar.
    expect(calls.some((c) => c.startsWith(`moveTo(${(n - 1) * 5},`))).toBe(true);
  });
});

describe('constant variables and alerts', () => {
  it('lets a variable set once to a constant be an input option', () => {
    const r = compileScript(`indicator("t")
A = "One"
B = "Two"
G = "Group " + "1"
pick = input.string(A, "Pick", options = [A, B], group = G)
plot(pick == A ? 1 : 2)`);
    if (!r.ok) throw new Error(r.error.format());
    expect(r.engine.inputs[0].options).toEqual(['One', 'Two']);
    expect(r.engine.inputs[0].group).toBe('Group 1');
  });

  it('rejects changing such a variable later', () => {
    expect(errorOf(`A = 5
len = input.int(A, "Len")
A := 6
plot(len)`)).toBe("3:17 'A' is used here as a constant, so it cannot be changed with := later");
  });

  it('accepts alert() calls without effect', () => {
    expect(last(`if close > open
    alert("up", alert.freq_once_per_bar_close)
plot(1)`)).toBe(1);
  });
});
