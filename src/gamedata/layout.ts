import type { LayoutRules, Spot } from "./table.ts";

export type Px = [spot: Spot, px: number];
export type Icon = [id: string, type: number, at: Spot];
export type HolderJob = {
  scale: number;
  fixed: Px[];
  native: { at: Spot; listed: boolean }[];
  spread: { middle: number[] | null; stepPx: number } | null;
  icons: [record: string, ...Icon][];
  kinds: Record<string, string>;
  drawn: Record<string, Spot>;
  apart: string[];
  groups: Record<string, string>;
};
export type HolderLayout = { icons: Icon[]; middles: [group: string, at: Spot][]; native: Spot[] };
type Placed = { record: string; kind: string; at: Spot; icons: Icon[] };

export const distXz = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const groupKey = (kind: string, members: readonly string[]) => `${kind}|${[...members].sort().join(",")}`;

function firstLeast<T>(items: readonly T[], cost: (item: T) => number): T {
  let best = items[0], least = cost(best);
  for (const item of items.slice(1)) {
    const c = cost(item);
    if (c < least) {
      best = item;
      least = c;
    }
  }
  return best;
}

export function freeSpot(at: Spot, placed: readonly Px[], taken: (q: Spot) => boolean, scale: number,
  r: LayoutRules): Spot {
  const p = firstLeast(placed, (q) => distXz(q[0], at))[0];
  const away = distXz(at, p) > r.sameSpot ? Math.atan2(at[2] - p[2], at[0] - p[0]) : 0;
  const halfTurn = Math.floor(r.ringWays / 2), ways = r.ringWays;
  const order = [...Array(ways).keys()].sort((a, b) => Math.min(a, ways - a) - Math.min(b, ways - b));
  const spots: Spot[] = [];
  for (let ring = 1; ring <= r.rings; ring++)
    for (const k of order)
      spots.push([at[0] + Math.cos(away + k * Math.PI / halfTurn) * ring * r.nudgePx / 2 / scale, at[1],
        at[2] + Math.sin(away + k * Math.PI / halfTurn) * ring * r.nudgePx / 2 / scale]);
  const free = spots.find((q) => !taken(q));
  return free ?? firstLeast(spots, (q) => -Math.min(...placed.map((c) => distXz(q, c[0]))));
}

export function touching(points: readonly Spot[], near: (a: Spot, b: Spot) => boolean): number[][] {
  let groups: number[][] = [];
  points.forEach((p, i) => {
    const hit = groups.filter((g) => g.some((j) => near(points[j], p)));
    groups = [...groups.filter((g) => !hit.includes(g)), [...hit.flat(), i]];
  });
  return groups.filter((g) => g.length > 1).map((g) => [...g].sort((a, b) => a - b));
}

function* orders(cells: number, n: number, taken: number[] = []): Generator<number[]> {
  if (taken.length === n) {
    yield taken;
    return;
  }
  for (let g = 0; g < cells; g++)
    if (!taken.includes(g))
      yield* orders(cells, n, [...taken, g]);
}

export function square(points: readonly Spot[], step: number, middle: number[] | null, r: LayoutRules): Spot[] {
  const n = points.length, cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
  const [cx, cz] = middle ?? [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[2], 0) / n];
  const grid: Spot[] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++)
      grid.push([cx + (i - (cols - 1) / 2) * step, points[0][1], cz + (j - (rows - 1) / 2) * step]);
  let best: number[];
  if (n <= r.largestBestSquare) {
    best = firstLeast([...orders(grid.length, n)],
      (order) => points.reduce((s, p, i) => s + distXz(p, grid[order[i]]), 0));
  } else {
    const free = new Set(grid.keys());
    best = points.map((p) => {
      const g = firstLeast([...free], (c) => distXz(p, grid[c]));
      free.delete(g);
      return g;
    });
  }
  return best.map((g) => grid[g]);
}

function spread(job: HolderJob, r: LayoutRules, middle: number[] | null, stepPx: number): Spot[] {
  const scale = job.scale;
  const placed: Px[] = [...job.fixed.map(([t]): Px => [t, r.placePx]),
    ...job.native.flatMap((n): Px[] => (n.listed ? [[n.at, r.nudgePx]] : []))];
  const taken = (q: Spot) => placed.some(([p, px]) => distXz(p, q) * scale < px);
  const added = job.native.filter((n) => !n.listed).map((n) => n.at);
  const spots = new Map<number, Spot>();
  for (const cluster of touching(added, (a, b) => distXz(a, b) * scale < 2 * r.nudgePx)) {
    const grid = square(cluster.map((j) => added[j]), stepPx / scale, middle, r);
    cluster.forEach((i, k) => spots.set(i, grid[k]));
  }
  let k = 0;
  return job.native.map((n) => {
    if (n.listed)
      return n.at;
    const t = spots.get(k) ?? (placed.length && taken(n.at) ? freeSpot(n.at, placed, taken, scale, r) : n.at);
    placed.push([t, r.nudgePx]);
    k++;
    return t;
  });
}

export function nudged(start: Spot, placed: readonly Px[], own: number, scale: number, r: LayoutRules): Spot {
  const near = (a: Spot, b: Spot, px: number) => distXz(a, b) * scale < px;
  const taken = (q: Spot) => placed.some(([p, px]) => near(p, q, Math.max(px, own)));
  let at = start;
  for (let i = 0; i < r.nudges; i++) {
    const hit = placed.find(([p, px]) => near(p, at, Math.max(px, own)));
    if (!hit)
      break;
    const [h, px] = hit, reach = Math.max(px, own), dx = at[0] - h[0], dz = at[2] - h[2], d = Math.hypot(dx, dz);
    const [ux, uz] = d > r.sameSpot ? [dx / d, dz / d] : [1, 0];
    const away = (reach + r.nudgeEpsilonPx) / scale;
    at = [h[0] + ux * away, at[1], h[2] + uz * away];
  }
  return taken(at) ? freeSpot(start, placed, taken, scale, r) : at;
}

function grouped(job: HolderJob, r: LayoutRules, out: HolderLayout): Placed[] {
  const recs: Placed[] = [];
  for (const [record, ...icon] of job.icons) {
    const known = recs.find((p) => p.record === record);
    if (known)
      known.icons.push(icon);
    else
      recs.push({ record, kind: job.kinds[record], at: icon[2], icons: [icon] });
  }
  const apart = new Set(job.apart), used = new Set<number>(), placed: Placed[] = [];
  const scale = job.scale;
  recs.forEach((p, i) => {
    if (used.has(i))
      return;
    const kind = p.kind, cluster = [i];
    if (r.grouped.includes(kind) && !apart.has(p.record))
      for (let k = 0; k < cluster.length; k++)
        recs.forEach((q, j) => {
          if (!used.has(j) && !cluster.includes(j) && q.kind === kind && !apart.has(q.record) &&
            distXz(recs[cluster[k]].at, q.at) * scale < r.groupPx)
            cluster.push(j);
        });
    cluster.forEach((j) => used.add(j));
    const members = cluster.map((j) => recs[j].record), group = job.groups[groupKey(kind, members)];
    if (cluster.length === 1 || !group) {
      placed.push(...cluster.map((j) => recs[j]));
      return;
    }
    const middle = [0, 1, 2].map((q) => cluster.reduce((s, j) => s + recs[j].at[q], 0) / cluster.length);
    out.middles.push([group, middle]);
    placed.push({ record: group, kind, at: middle,
      icons: p.icons.map(([id, type]): Icon => [group + id.slice(p.record.length), type, middle]) });
  });
  return placed;
}

export function layOut(job: HolderJob, r: LayoutRules): HolderLayout {
  const out: HolderLayout = { icons: [], middles: [], native: [] };
  out.native = job.spread ? spread(job, r, job.spread.middle, job.spread.stepPx) : job.native.map((n) => n.at);
  const placed: Px[] = [...job.fixed, ...out.native.map((at): Px => [at, r.nudgePx])];
  const recs = grouped(job, r, out), atGameSpot = (p: Placed) => r.atGameSpot.includes(p.kind);
  for (const p of recs.filter(atGameSpot)) {
    placed.push([p.at, r.nudgePx]);
    out.icons.push(...p.icons.map(([id, type]): Icon => [id, type, p.at]));
  }
  for (const p of recs.filter((q) => !atGameSpot(q))) {
    const own = r.placeKinds.includes(p.kind) ? r.placePx : r.nudgePx;
    const at = nudged(job.drawn[p.record] ?? p.at, placed, own, job.scale, r);
    placed.push([at, own]);
    out.icons.push(...p.icons.map(([id, type]): Icon => [id, type, at]));
  }
  return out;
}
