import type { Rec } from "../data.ts";
import { cached } from "../cached.ts";
import type { Placed, Placements } from "./placements.ts";
import { placementRef, ranked, sortedIds } from "./references.ts";
import { GAME, RULES, type Row } from "./table.ts";

export type Resolved = { map: string; placed: Placed };
export type Wanting = { wantActor(map: string, actor: string): void; wantLinks(map: string, actor: string): void };
export type Stock = { item: string; flag?: string; fewest?: 1; or?: { item: string; flags: string[]; all?: 1 } };
export type Ware = { item: string; sold: boolean };

const OWN = ["members", "cat", "song", "where", "grave", "flag", "talk", "usable", "age", "needs", "night",
  "scrubs"] as const;
const OPENED = "IsTreasureBoxOpen.", PLANTED = "IsPlantedMagicBean_SmallFarm.";
const idsOf = new WeakMap<readonly Placed[], string[]>();
const sortedOf = (placed: readonly Placed[]) => sortedIds(placed.map((p) => p.id));
const WARE = new RegExp(GAME.ware);

export class Made {
  readonly rec: Rec;
  places: Resolved[] = [];

  constructor(readonly row: Row, readonly index: number) {
    this.rec = { id: row.id, kind: row.kind };
    for (const k of OWN)
      if (row[k] !== undefined)
        Object.assign(this.rec, { [k]: row[k] });
  }

  get id(): string {
    return this.row.id;
  }
}

const memberOf = (group: string) => (id: string) => `${group}${BigInt(`0x${id}`)}`;
export const openedFlag = memberOf(OPENED), plantedFlag = memberOf(PLANTED);

const text = (p: Placed, key: string) => (typeof p.params[key] === "string" ? p.params[key] as string : "");
const shopIndex = (p: Placed) => (typeof p.params[GAME.shopItemIndex] === "number"
  ? p.params[GAME.shopItemIndex] as number : 0);

export const refsOf = (row: Row) => [row.ref, ...(row.refs ?? [])].filter((t): t is string => !!t);
export const levelsOf = (row: Row) => refsOf(row).flatMap((t) => placementRef(t)?.map ?? []);

export function placesOf(texts: readonly (string | undefined)[], reads: Placements): Resolved[] {
  return texts.flatMap((t) => {
    const ref = t ? placementRef(t) : null;
    if (!ref)
      return [];
    const placed = reads.ofActor(ref.map, ref.actor);
    const id = ranked(cached(idsOf, placed, sortedOf), ref.rank), found = placed.find((p) => p.id === id);
    return found ? [{ map: ref.map, placed: found }] : [];
  });
}

export function wantReads(row: Row, reads: Wanting) {
  const want = (t: string | undefined) => {
    const ref = t ? placementRef(t) : null;
    if (ref)
      reads.wantActor(ref.map, ref.actor);
  };
  [row.ref, ...(row.refs ?? []), row.at, ...(row.ats ?? []), row.bottle?.ref].forEach(want);
  Object.values(row.inside ?? {}).flat().forEach(want);
  for (const v of row.shop ?? []) {
    (v.soldOut ?? []).forEach(want);
    const keeper = v.keeper ? placementRef(v.keeper) : null;
    if (keeper)
      reads.wantLinks(keeper.map, keeper.actor);
  }
  if (RULES.anchored.includes(row.kind))
    for (const level of levelsOf(row))
      reads.wantActor(level, RULES.warpAnchor);
}

export function wantSquares(reads: Wanting) {
  for (const s of Object.values(RULES.squares)) {
    const ref = placementRef(s.at);
    if (ref)
      reads.wantActor(ref.map, ref.actor);
  }
}

export function chestFacts(m: Made) {
  const placed = m.places.map((r) => r.placed);
  m.rec.drop = placed.map((p) => text(p, GAME.drop)).filter(Boolean).at(-1) ?? "";
  const instead = placed.filter((p) => text(p, GAME.checkActor) && text(p, GAME.substitute)).at(-1);
  if (instead)
    m.rec.instead = { has: text(instead, GAME.checkActor), item: text(instead, GAME.substitute) };
  if (placed.length && !m.rec.drop)
    m.rec.fewest = 1;
}

export function stockOf(p: Placed | undefined, row: Pick<Row, "once" | "sells">): Stock[] {
  if (!p)
    return [];
  const items = GAME.stockItems.map((k) => text(p, k)).filter(Boolean);
  if (!items.length && row.sells)
    return row.sells.map((s) => ({ ...s }));
  return items.map((item) => ({ item, ...(row.once && items.length === 1 ? { flag: row.once } : {}) }));
}

export function countsOf(row: Row, reads: Placements): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [key, texts] of Object.entries(row.inside ?? {})) {
    const perMap = new Map<string, number>();
    for (const r of placesOf(texts, reads))
      perMap.set(r.map, (perMap.get(r.map) ?? 0) + 1);
    if (perMap.size)
      counts[key] = Math.max(...perMap.values());
  }
  return counts;
}

export function waresOf(version: { keeper?: string; soldOut?: string[] }, reads: Placements): Ware[] {
  const [keeper] = placesOf([version.keeper], reads);
  if (!keeper)
    return [];
  const sale = [...new Set(keeper.placed.links)].flatMap((id) => {
    const p = reads.inMap(keeper.map, id);
    return p && WARE.test(p.actor) ? [p] : [];
  }).sort((a, b) => shopIndex(a) - shopIndex(b));
  const sold = new Set<number>();
  for (const board of placesOf(version.soldOut ?? [], reads)) {
    const distances = sale.map((it) => Math.hypot(...it.at.map((c, q) => c - board.placed.at[q])));
    const near = distances.reduce((best, d, i) => (d < distances[best] ? i : best), 0);
    if (distances.length && distances[near] < RULES.soldNear)
      sold.add(near);
  }
  return sale.map((p, i) => ({ item: p.actor, sold: sold.has(i) }));
}
