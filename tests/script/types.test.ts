import { describe, expect, it } from 'vitest';
import { compileScript } from '../../src/script/engine';
import { CANDLES, expectSeriesClose, plotValues, run } from './fixtures';

const n = CANDLES.length;
const close = CANDLES.map((b) => b.close);

/** Runs a script body under indicator() and returns plot values. */
function values(src: string, plot = 0): number[] {
  return plotValues(run(`indicator("t")\n${src}`), plot);
}

/** The value of plot `plot` on the last bar. */
function last(src: string, plot = 0): number {
  return values(src, plot)[n - 1];
}

/** The compile or run error of a script body, as "line:col message". */
function errorOf(src: string): string {
  const r = compileScript(`indicator("t")\n${src}`);
  if (!r.ok) return r.error.format();
  const res = r.engine.run(CANDLES);
  if (res.error) return res.error.format();
  throw new Error('expected an error');
}

describe('user-defined types', () => {
  it('creates objects with defaults, positional and named arguments', () => {
    const src = `type Pt
    int x
    float y = 1.5
    bool on = true
    string tag = "a"
a = Pt.new()
b = Pt.new(3, 4.25)
c = Pt.new(y = 7, x = 2)
plot(na(a.x) ? -1 : a.x)
plot(a.y)
plot(a.on ? 1 : 0)
plot(b.x + b.y)
plot(c.x * 10 + c.y)
plot(a.tag == "a" ? 1 : 0)`;
    expect(last(src, 0)).toBe(-1);
    expect(last(src, 1)).toBe(1.5);
    expect(last(src, 2)).toBe(1);
    expect(last(src, 3)).toBe(7.25);
    expect(last(src, 4)).toBe(27);
    expect(last(src, 5)).toBe(1);
  });

  it('sets fields with := and compound operators, converting to the field type', () => {
    const src = `type Acc
    int n = 0
    float sum = 0
var acc = Acc.new()
acc.n += 1
acc.sum := acc.sum + close
plot(acc.n)
plot(acc.sum / acc.n)
o = Acc.new()
o.n := 2.9
plot(o.n)`;
    expectSeriesClose(values(src, 0), close.map((_, i) => i + 1));
    let s = 0;
    expectSeriesClose(values(src, 1), close.map((c, i) => (s += c) / (i + 1)), 1e-6);
    expect(last(src, 2)).toBe(2);
  });

  it('shares objects by reference and copies them on request', () => {
    const src = `type Box
    float v = 0
a = Box.new(1)
b = a
b.v := 5
c = a.copy()
c.v := 9
d = Box.copy(a)
d.v := 11
plot(a.v)
plot(c.v)
plot(d.v)`;
    expect(last(src, 0)).toBe(5);
    expect(last(src, 1)).toBe(9);
    expect(last(src, 2)).toBe(11);
  });

  it('keeps objects in arrays and changes them through loop variables', () => {
    const src = `type Item
    bool act = false
    int hits = 0
var items = array.from(Item.new(), Item.new(true), Item.new(true))
for it in items
    if it.act
        it.hits += 1
first = items.get(0)
plot(items.get(1).hits)
plot(first.hits)
plot(items.size())`;
    expectSeriesClose(values(src, 0), close.map((_, i) => i + 1));
    expect(last(src, 1)).toBe(0);
    expect(last(src, 2)).toBe(3);
  });

  it('reads and sets nested fields', () => {
    const src = `type Inner
    float v = 1
type Outer
    Inner in
    int k = 0
o = Outer.new(Inner.new(2))
o.in.v := o.in.v * 3
o.k += 4
plot(o.in.v)
plot(o.k)`;
    expect(last(src, 0)).toBe(6);
    expect(last(src, 1)).toBe(4);
  });

  it('passes objects to functions and methods', () => {
    const src = `type Rng
    float lo
    float hi
width(Rng r) => r.hi - r.lo
method widen(Rng r, float by) =>
    r.lo -= by
    r.hi += by
    r
r = Rng.new(low, high)
r.widen(1)
plot(width(r))
plot(Rng.new(1, 3).widen(2).hi)`;
    expectSeriesClose(values(src, 0), CANDLES.map((b) => b.high - b.low + 2), 1e-9);
    expect(last(src, 1)).toBe(5);
  });

  it('treats an object variable set to na as na', () => {
    const src = `type T
    int v = 1
T t = na
plot(na(t) ? 1 : 0)
t := T.new()
plot(na(t) ? 1 : 0)`;
    expect(last(src, 0)).toBe(1);
    expect(last(src, 1)).toBe(0);
  });

  it('accepts typed declarations, array and map types of user-defined types', () => {
    const src = `type P
    float x
var array<P> ps = array.new<P>()
var map<string, P> byName = map.new<string, P>()
P p = P.new(close)
ps.push(p)
byName.put("last", p)
array<chart.point> pts = array.new<chart.point>()
plot(ps.size())
plot(byName.get("last").x)
plot(pts.size())`;
    expectSeriesClose(values(src, 0), close.map((_, i) => i + 1));
    expectSeriesClose(values(src, 1), close);
    expect(last(src, 2)).toBe(0);
  });

  it('parses export type and comments in the field list', () => {
    const src = `export type Q
    int a = 1    // first
    // a comment line
    float b = 2
plot(Q.new().a + Q.new().b)`;
    expect(last(src)).toBe(3);
  });

  it('reports type errors clearly', () => {
    expect(errorOf('type T\n    int a\nt = T.new()\nplot(t.b)')).toBe("5:6 'T' has no field 'b'");
    expect(errorOf('type T\n    int a\nt = T.new()\nt.b := 1')).toBe("5:3 'T' has no field 'b'");
    expect(errorOf('type T\n    Foo a')).toBe("3:5 Unknown type 'Foo'");
    expect(errorOf('type T\n    int a\n    int a')).toBe("4:9 'a' is already a field of 'T'");
    expect(errorOf('type T\n    int a\ntype T\n    int b')).toBe("4:1 Type 'T' is already declared");
    expect(errorOf('type T\n    int a\nT t = na\nplot(t.a)')).toMatch(/^5:6 Cannot read or set 'a': the object is na/);
    expect(errorOf('type T\n    int a\nx = T.new(1, 2)')).toMatch(/'T.new' takes at most 1 argument/);
    expect(errorOf('type T\n    int a\nx = T.make()')).toMatch(/'T' has no function 'make'/);
    expect(errorOf('enum Dir\n    up\n    down')).toBe("2:1 User-defined enums are not supported yet");
    expect(errorOf('if close > open\n    type T\n        int a')).toMatch(/Types can only be declared at the top level/);
    expect(errorOf('Foo x = na')).toBe("2:1 Unknown type 'Foo'");
  });
});

describe('maps', () => {
  it('puts, gets, removes and counts entries', () => {
    const src = `m = map.new<string, float>()
m.put("a", 1)
m.put("b", 2)
old = m.put("a", 5)
gone = m.remove("b")
plot(m.get("a"))
plot(old)
plot(gone)
plot(m.size())
plot(m.contains("b") ? 1 : 0)
plot(nz(m.get("missing"), -1))
plot(map.size(m))`;
    expect(last(src, 0)).toBe(5);
    expect(last(src, 1)).toBe(1);
    expect(last(src, 2)).toBe(2);
    expect(last(src, 3)).toBe(1);
    expect(last(src, 4)).toBe(0);
    expect(last(src, 5)).toBe(-1);
    expect(last(src, 6)).toBe(1);
  });

  it('keeps insertion order for keys, values and for ... in', () => {
    const src = `m = map.new<int, float>()
m.put(3, 30)
m.put(1, 10)
m.put(2, 20)
k = m.keys()
v = m.values()
s = 0.0
for [key, val] in m
    s += key * val
plot(k.get(0))
plot(v.get(2))
plot(s)`;
    expect(last(src, 0)).toBe(3);
    expect(last(src, 1)).toBe(20);
    expect(last(src, 2)).toBe(90 + 10 + 40);
  });

  it('keeps counts across bars in a var map', () => {
    const src = `var counts = map.new<string, int>()
key = close > open ? "up" : "down"
counts.put(key, nz(counts.get(key)) + 1)
plot(nz(counts.get("up")) + nz(counts.get("down")))`;
    expectSeriesClose(values(src), close.map((_, i) => i + 1));
  });

  it('copies maps, merges them and clears them', () => {
    const src = `a = map.new<string, int>()
a.put("x", 1)
b = a.copy()
b.put("y", 2)
c = map.new<string, int>()
c.put_all(b)
a.clear()
plot(a.size())
plot(b.size())
plot(c.get("y"))`;
    expect(last(src, 0)).toBe(0);
    expect(last(src, 1)).toBe(2);
    expect(last(src, 2)).toBe(2);
  });

  it('picks the array or map built-in by the receiver and evaluates it once', () => {
    const src = `m = map.new<string, int>()
m.put("k", 7)
a = array.from(4, 5)
outer = array.from(array.from(1), array.from(1, 2), array.from(1, 2, 3))
plot(m.get("k") + a.get(1))
plot(outer.shift().size())
plot(outer.size())`;
    expect(last(src, 0)).toBe(12);
    expect(last(src, 1)).toBe(1);
    expect(last(src, 2)).toBe(2);
  });

  it('rejects na keys', () => {
    expect(errorOf('m = map.new<string, int>()\nm.put(na, 1)')).toMatch(/map.put: the key cannot be na/);
  });
});
