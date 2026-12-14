import { cached } from "./cached.ts";
import type { GameIcon } from "longshot";
import { drawnRecord, entryPlace, PAGES, pageSlots, parsePlaceEntry, plainEntry, record, type Page, type Rec,
  whenData } from "./data.ts";

export type Spot = { xz: [number, number]; floor: number | undefined };
export type Thing = Spot & { entry: string; rec: Rec };

export const onFloor = (floor: number | undefined): { floor?: number } => (floor === undefined ? {} : { floor });

const things = new Map<string, readonly Thing[]>();
whenData(() => things.clear());

const floorOf = (pg: Page, index: number | null | undefined) =>
  (index === null || index === undefined ? undefined : (pg.low ?? 0) + index);

function made(page: string): readonly Thing[] {
  const pg = PAGES[page];
  if (!pg)
    return [];
  const out: Thing[] = [];
  pageSlots(pg).forEach(([entry, floor], i) => {
    const rec = drawnRecord(entry), at = pg.pos?.[i];
    if (rec && at)
      out.push({ entry: plainEntry(page, entry), rec, xz: [at[0], at[1]], floor: floorOf(pg, floor) });
  });
  for (const [id, x, z, floor] of pg.chests ?? []) {
    const rec = record(id);
    if (rec)
      out.push({ entry: id, rec, xz: [x, z], floor: floorOf(pg, floor) });
  }
  return out;
}

export function thingsOn(page: string): readonly Thing[] {
  return cached(things, page, made);
}

export function spotOf(page: string, entry: string): Spot | null {
  const thing = thingsOn(page).find((t) => t.entry === entry);
  if (thing)
    return thing;
  const xz = entryPlace(page, entry);
  return xz ? { xz: [xz[0], xz[1]], floor: undefined } : null;
}

const SAME_SPOT = 0.5;
const near = (a: readonly number[], b: readonly number[]) =>
  Math.abs(a[0] - b[0]) < SAME_SPOT && Math.abs(a[1] - b[1]) < SAME_SPOT;

function gamePlaceAt(page: string, xz: readonly number[]): string | undefined {
  const pg = PAGES[page];
  const found = pg && pageSlots(pg).find(([e], k) => parsePlaceEntry(e) && pg.pos?.[k] && near(pg.pos[k], xz));
  return found ? plainEntry(page, found[0]) : undefined;
}

export function gameIconEntry(g: GameIcon): string | undefined {
  const page = g.at.page, xz = g.at.xz;
  switch (g.kind) {
    case "chest":
      return thingsOn(page).find((t) => t.rec.kind === "chest" && t.rec.placement === g.placement)?.entry;
    case "skull":
    case "heart":
      return PAGES[page]?.collect?.find(([, x, z]) => near([x, z], xz))?.[0];
    case "facility":
      return gamePlaceAt(page, xz);
    default:
      return undefined;
  }
}
