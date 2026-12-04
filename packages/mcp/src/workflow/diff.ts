import { CHANGE_CAP, marker, NEVER_CLIP } from "./clip.ts";
import type { Rest } from "./clip.ts";

type Sign = " " | "-" | "+";

type Run = [sign: Sign, count: number];

type Same = (x: number, y: number) => boolean;

interface Line {
  sign: Sign;
  text: string;
  lineInNew: number;
}

type Span = [from: number, to: number];

interface Changes {
  partner: Array<Span>;
  others: Array<Span>;
}

const CONTEXT = 1;

export const LINE_CAP = 350;

const LEAD = 40;

const MIN_ELIDED = 2;

const MAX_EDITS = 1000;

export function lineDiff(from: string, to: string, rest: Rest): string {
  const lines = numbered(split(from), split(to));
  if (lines.every((line) => line.sign === " ")) {
    return from === to ? "No change." : "Only line endings changed.";
  }
  const all = whole(lines);
  if (rest === NEVER_CLIP) {
    return all;
  }
  let diff = "";
  let shown = 0;
  rows: for (const [first, last] of hunks(lines)) {
    const header = `${diff === "" ? "" : "\n"}@@ line ${nth(lines, first).lineInNew} @@`;
    if (diff.length + header.length + 4 > CHANGE_CAP) {
      break;
    }
    diff += header;
    shown += header.length;
    let changes = new Map<number, Changes>();
    let removed = new Map<string, string>();
    for (let n = first; n <= last; n++) {
      const { sign, text } = nth(lines, n);
      if (sign !== " " && (n === first || nth(lines, n - 1).sign === " ")) {
        changes = blockChanges(lines, n, CHANGE_CAP - diff.length);
        removed = new Map();
      }
      const room = CHANGE_CAP - diff.length - 3;
      if (room < 1) {
        break rows;
      }
      const windows = visible(text, Math.min(LINE_CAP, room), changes.get(n));
      const row = excerpt(text, windows);
      if (sign === "+" && (removed.get(row) ?? text) !== text) {
        break rows;
      }
      if (sign === "-") {
        removed.set(row, text);
      }
      diff += `\n${sign} ${row}`;
      shown += 3 + windows.reduce((sum, [start, end]) => sum + end - start, 0);
    }
  }
  return shown === all.length ? diff : `${diff}${marker(all.length - shown, rest)}`;
}

function split(text: string): Array<string> {
  return text === "" ? [] : text.split(/\r\n|\r|\n/);
}

function numbered(a: ReadonlyArray<string>, b: ReadonlyArray<string>): Array<Line> {
  const lines: Array<Line> = [];
  let x = 0;
  let y = 0;
  for (const [sign, count] of script(a.length, b.length, (i, j) => a[i] === b[j])) {
    for (let n = 0; n < count; n++) {
      lines.push({ sign, text: sign === "+" ? nth(b, y) : nth(a, x), lineInNew: y + 1 });
      if (sign !== "+") {
        x++;
      }
      if (sign !== "-") {
        y++;
      }
    }
  }
  return lines;
}

function script(n: number, m: number, same: Same): Array<Run> {
  const [head, tail] = ends(n, m, same);
  const runs: Array<Run> = [];
  add(runs, " ", head);
  for (const [sign, count] of myers(same, head, n - tail, m - tail)) {
    add(runs, sign, count);
  }
  add(runs, " ", tail);
  return runs;
}

function ends(n: number, m: number, same: Same): [head: number, tail: number] {
  let head = 0;
  while (head < n && head < m && same(head, head)) {
    head++;
  }
  let tail = 0;
  while (tail < n - head && tail < m - head && same(n - 1 - tail, m - 1 - tail)) {
    tail++;
  }
  return [head, tail];
}

function chars(a: string, b: string): Same {
  return (x, y) => a.charCodeAt(x) === b.charCodeAt(y);
}

function add(runs: Array<Run>, sign: Sign, count: number): void {
  if (count === 0) {
    return;
  }
  const last = runs.at(-1);
  if (sign === "-" && last?.[0] === "+") {
    const before = runs.at(-2);
    if (before?.[0] === "-") {
      before[1] += count;
    } else {
      runs.splice(-1, 0, ["-", count]);
    }
  } else if (last?.[0] === sign) {
    last[1] += count;
  } else {
    runs.push([sign, count]);
  }
}

function myers(same: Same, start: number, endA: number, endB: number): Array<Run> {
  const n = endA - start;
  const m = endB - start;
  const most = Math.min(n + m, MAX_EDITS);
  const reached = new Diagonals(most + 1);
  const trace: Array<Diagonals> = [];
  for (let d = 0; d <= most; d++) {
    trace.push(reached.around(d));
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && reached.get(k - 1) < reached.get(k + 1));
      let x = down ? reached.get(k + 1) : reached.get(k - 1) + 1;
      let y = x - k;
      while (x < n && y < m && same(start + x, start + y)) {
        x++;
        y++;
      }
      reached.set(k, x);
      if (x >= n && y >= m) {
        return backtrack(trace, n, m);
      }
    }
  }
  let x = 0;
  let y = 0;
  for (let k = -most; k <= most; k += 2) {
    const kx = reached.get(k);
    if (kx <= n && kx - k <= m && 2 * kx - k > x + y) {
      x = kx;
      y = kx - k;
    }
  }
  return [...backtrack(trace, x, y), ["-", n - x], ["+", m - y]];
}

function backtrack(trace: ReadonlyArray<Diagonals>, endX: number, endY: number): Array<Run> {
  const out: Array<Run> = [];
  let x = endX;
  let y = endY;
  for (let d = trace.length - 1; d >= 0; d--) {
    const reached = nth(trace, d);
    const k = x - y;
    const down = k === -d || (k !== d && reached.get(k - 1) < reached.get(k + 1));
    const before = down ? k + 1 : k - 1;
    const beforeX = reached.get(before);
    const kept = Math.max(0, Math.min(x - beforeX, y - (beforeX - before)));
    out.push([" ", kept]);
    x -= kept;
    y -= kept;
    if (d === 0) {
      continue;
    }
    out.push(down ? ["+", 1] : ["-", 1]);
    if (down) {
      y--;
    } else {
      x--;
    }
  }
  return out.reverse();
}

class Diagonals {
  private readonly radius: number;
  private readonly x: Int32Array;

  constructor(radius: number, x = new Int32Array(2 * radius + 1)) {
    this.radius = radius;
    this.x = x;
  }

  get(k: number): number {
    return nth(this.x, k + this.radius);
  }

  set(k: number, x: number): void {
    this.x[k + this.radius] = x;
  }

  around(d: number): Diagonals {
    return new Diagonals(d + 1, this.x.slice(this.radius - d - 1, this.radius + d + 2));
  }
}

function nth<T>(items: ArrayLike<T>, n: number): T {
  const item = items[n];
  if (item === undefined) {
    throw new RangeError(`No item at ${n}`);
  }
  return item;
}

function hunks(lines: ReadonlyArray<Line>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  lines.forEach(({ sign }, n) => {
    if (sign === " ") {
      return;
    }
    const first = Math.max(0, n - CONTEXT);
    const last = Math.min(lines.length - 1, n + CONTEXT);
    const previous = out.at(-1);
    if (previous !== undefined && first <= previous[1] + 1) {
      previous[1] = last;
    } else {
      out.push([first, last]);
    }
  });
  return out;
}

function whole(lines: ReadonlyArray<Line>): string {
  return hunks(lines)
    .map(([first, last]) =>
      [
        `@@ line ${nth(lines, first).lineInNew} @@`,
        ...lines.slice(first, last + 1).map(({ sign, text }) => `${sign} ${text}`),
      ].join("\n"),
    )
    .join("\n");
}

function blockChanges(
  lines: ReadonlyArray<Line>,
  start: number,
  room: number,
): Map<number, Changes> {
  let end = start;
  while (end < lines.length && nth(lines, end).sign !== " ") {
    end++;
  }
  const showable = room / LEAD;
  const long: Array<number> = [];
  for (let n = start; n < end && long.length < showable; n++) {
    if (nth(lines, n).text.length > LINE_CAP) {
      long.push(n);
    }
  }
  const pairs: Array<Pair> = [];
  for (const n of long) {
    const best: Array<Pair> = [];
    for (let k = start; k < end; k++) {
      if (nth(lines, k).sign === nth(lines, n).sign) {
        continue;
      }
      const [removed, added] = nth(lines, n).sign === "-" ? [n, k] : [k, n];
      const [a, b] = [nth(lines, removed).text, nth(lines, added).text];
      const [head, tail] = ends(a.length, b.length, chars(a, b));
      const pair: Pair = [head + tail, removed, added];
      const worst = best.length === long.length ? best.at(-1) : undefined;
      if (worst !== undefined && byShared(pair, worst) >= 0) {
        continue;
      }
      const at = best.findIndex((other) => byShared(pair, other) < 0);
      best.splice(at < 0 ? best.length : at, 0, pair);
      best.length = Math.min(best.length, long.length);
    }
    pairs.push(...best);
  }
  pairs.sort(byShared);
  const changes = new Map<number, Changes>();
  const note = (n: number, kind: keyof Changes, spans: ReadonlyArray<Span>) => {
    const known = changes.get(n) ?? { partner: [], others: [] };
    known[kind].push(...spans);
    changes.set(n, known);
  };
  const differ = (removed: number, added: number, kind: keyof Changes) => {
    const [inRemoved, inAdded] = differences(nth(lines, removed).text, nth(lines, added).text);
    note(removed, kind, inRemoved);
    note(added, kind, inAdded);
  };
  for (const [, removed, added] of pairs) {
    if (!changes.has(removed) && !changes.has(added)) {
      differ(removed, added, "partner");
    }
  }
  const shown = (n: number) =>
    excerpt(nth(lines, n).text, visible(nth(lines, n).text, LINE_CAP, changes.get(n)));
  for (const removed of long.filter((n) => nth(lines, n).sign === "-")) {
    for (const added of long.filter((n) => nth(lines, n).sign === "+")) {
      if (nth(lines, removed).text !== nth(lines, added).text && shown(removed) === shown(added)) {
        differ(removed, added, "others");
      }
    }
  }
  return changes;
}

type Pair = [shared: number, removed: number, added: number];

function byShared(a: Pair, b: Pair): number {
  return b[0] - a[0] || a[1] - b[1] || a[2] - b[2];
}

function differences(a: string, b: string): [Array<Span>, Array<Span>] {
  const old: Array<Span> = [];
  const next: Array<Span> = [];
  let x = 0;
  let y = 0;
  let previous: Sign = " ";
  let inOld: Span = [0, 0];
  let inNext: Span = [0, 0];
  for (const [sign, count] of script(a.length, b.length, chars(a, b))) {
    if (sign === " ") {
      x += count;
      y += count;
    } else {
      if (previous === " ") {
        inOld = [x, x];
        inNext = [y, y];
        old.push(inOld);
        next.push(inNext);
      }
      if (sign === "-") {
        x += count;
      } else {
        y += count;
      }
      inOld[1] = x;
      inNext[1] = y;
    }
    previous = sign;
  }
  return [old, next];
}

function visible(text: string, budget: number, changes?: Changes): Array<Span> {
  if (text.length <= budget) {
    return [[0, text.length]];
  }
  if (changes === undefined || changes.partner.length + changes.others.length === 0) {
    return fit(text, [[0, text.length]], budget);
  }
  let windows = fit(text, merge(around(text, changes.partner)), budget);
  for (const window of around(text, changes.others)) {
    const wider = merge([...windows, window]);
    if (excerpt(text, wider).length <= budget) {
      windows = wider;
    }
  }
  return windows;
}

function around(text: string, spans: ReadonlyArray<Span>): Array<Span> {
  return spans.map(([from, to]) => {
    const start = snap(text, Math.max(0, from - LEAD));
    const end = to + LEAD;
    return [
      start < MIN_ELIDED ? 0 : start,
      text.length - end < MIN_ELIDED ? text.length : snap(text, end),
    ];
  });
}

function merge(windows: ReadonlyArray<Span>): Array<Span> {
  const out: Array<Span> = [];
  for (const [from, to] of [...windows].sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last !== undefined && from <= last[1] + 1) {
      last[1] = Math.max(last[1], to);
    } else {
      out.push([from, to]);
    }
  }
  return out;
}

function fit(text: string, windows: ReadonlyArray<Span>, budget: number): Array<Span> {
  const out: Array<Span> = [];
  let used = 0;
  let at = 0;
  for (const [from, to] of windows) {
    const gap = from > at ? 1 : 0;
    if (used + gap + to - from + (to < text.length ? 1 : 0) > budget) {
      const end = snap(text, from + budget - used - gap - 1);
      if (end > from) {
        out.push([from, end]);
      }
      break;
    }
    out.push([from, to]);
    used += gap + to - from;
    at = to;
  }
  return out;
}

function snap(text: string, at: number): number {
  return at > 0 && at < text.length && /[\uD800-\uDBFF]/.test(text.charAt(at - 1)) ? at - 1 : at;
}

function excerpt(text: string, windows: ReadonlyArray<Span>): string {
  let out = "";
  let at = 0;
  for (const [from, to] of windows) {
    out += `${from > at ? "…" : ""}${text.slice(from, to)}`;
    at = to;
  }
  return at < text.length ? `${out}…` : out;
}
