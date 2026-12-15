/** A unified diff of two texts, for `--dry-run` (Myers' algorithm on lines; no dependency). */

type Op = [kind: " " | "-" | "+", line: string];

function diffLines(a: string[], b: string[]): Op[] {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  const v = new Int32Array(2 * max + 2);
  const trace: Int32Array[] = [];
  outer: for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && (v[max + k - 1] as number) < (v[max + k + 1] as number));
      let x = down ? (v[max + k + 1] as number) : (v[max + k - 1] as number) + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[max + k] = x;
      if (x >= n && y >= m) break outer;
    }
  }
  // walk back through the trace
  const ops: Op[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const vd = trace[d] as Int32Array;
    const k = x - y;
    const down = k === -d || (k !== d && (vd[max + k - 1] as number) < (vd[max + k + 1] as number));
    const prevK = down ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : (vd[max + prevK] as number);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      ops.push([" ", a[--x] as string]);
      y--;
    }
    if (d === 0) break;
    if (down) ops.push(["+", b[--y] as string]);
    else ops.push(["-", a[--x] as string]);
  }
  while (x > 0 && y > 0) {
    ops.push([" ", a[--x] as string]);
    y--;
  }
  return ops.reverse();
}

/** `--- a/<file>` / `+++ b/<file>` and hunks with three lines of context; empty when the texts are equal. */
export function unifiedDiff(file: string, before: string, after: string): string {
  if (before === after) return "";
  const ops = diffLines(before.split("\n"), after.split("\n"));
  const out = [`--- a/${file}`, `+++ b/${file}`];
  const changes = ops.map((op, i) => (op[0] === " " ? -1 : i)).filter((i) => i >= 0);
  let i = 0;
  while (i < changes.length) {
    const start = Math.max(0, (changes[i] as number) - 3);
    let end = Math.min(ops.length, (changes[i] as number) + 4);
    while (i + 1 < changes.length && (changes[i + 1] as number) - 3 <= end) end = Math.min(ops.length, (changes[++i] as number) + 4);
    i++;
    // line numbers of the hunk's first line in each text
    let aLine = 1;
    let bLine = 1;
    for (let j = 0; j < start; j++) {
      if ((ops[j] as Op)[0] !== "+") aLine++;
      if ((ops[j] as Op)[0] !== "-") bLine++;
    }
    const hunk = ops.slice(start, end);
    const aCount = hunk.filter((o) => o[0] !== "+").length;
    const bCount = hunk.filter((o) => o[0] !== "-").length;
    out.push(`@@ -${aLine},${aCount} +${bLine},${bCount} @@`, ...hunk.map(([k, l]) => k + l));
  }
  return out.join("\n");
}
