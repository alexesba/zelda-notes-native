import { cached } from "../cached.ts";
import { gamePlaceEntry, type Page, pageSlots, type Rec } from "../data.ts";
import { type HolderJob, type HolderLayout, type Icon, type Px } from "./layout.ts";
import { actorIdOf, collectHearts, collectSigns, dungeonFloor, entries, type Entry, floorsOf, type Holder, holders,
  idOf, instanceIdOf, isDungeon, minFloor, nameOf, numberOf, spotOf, typeOf } from "./mapparam.ts";
import { pyRound } from "./numbers.ts";
import { areaOf, normalDungeon, type PageAreas, pageLevel } from "./page-areas.ts";
import type { TablePage, TablePlace, TableSpot } from "./place-table.ts";
import { type Made, placesOf, type Resolved } from "./records.ts";
import type { Placements } from "./placements.ts";
import { GAME, RULES, type Spot } from "./table.ts";

type Landing = { made: Made; at: Spot; map: string };
type Native = { made: Made; at: Spot; original: Spot; listed: boolean };
type LaidOut = { spots: number[][]; ticks: Set<number>; badges: [heart: string, j: number, inRow: number][];
  places: TablePlace[]; renames: [name: string, number: number][]; chests: TableSpot[] };
export type Door = { floor: number; entry: Entry };
type Prepared = {
  key: string; page: Entry; holder: Holder; facs: Entry[]; ticks: Icon[]; native: Native[]; job: HolderJob;
  firsts: [record: Rec, at: Spot][];
};
export type Index = {
  skulls: Map<string, Made>; heartsById: Map<string, Made>; heartsByFlag: Map<string, Made>;
  chests: Map<string, Made>; places: Map<string, Made>; containers: Map<string, Made>; groups: Map<string, Made>;
  byId: Map<string, Made>;
};

const BOSS_ROOM = 0, HAND_DIGITS = 2, SPOT_DIGITS = 1, ROOT_FLOOR = 0;
const HEART_HASHES = ["HeartPieceHash0", "HeartPieceHash1"], CHEST_HEART = 1, FLAG_HEART = 2;
const FACILITY = "Facility", TBOX = "TBox", ICON_TYPE = "IconType";
const ON_THE_MAPS_LISTS = new Set(["skull", "heart", "place", "container"]);
const D = RULES.doneSuffix;

const handSpot = (at: Spot, by: number[]) => at.map((v, i) => pyRound(v + (by[i] ?? 0), HAND_DIGITS));
const spot = (at: Spot) => [pyRound(at[0], SPOT_DIGITS), pyRound(at[2], SPOT_DIGITS)];
const placeEntry = (f: Entry) => gamePlaceEntry(numberOf(f, ICON_TYPE), nameOf(f));
const prizeHearts = (f: Entry) => HEART_HASHES.map((k) => idOf(f[k])).filter(Boolean);
const byRow = (a: { made: Made }, b: { made: Made }) => a.made.index - b.made.index;
const isBossRoom = (f: Entry) => numberOf(f, ICON_TYPE) === BOSS_ROOM;
const holderFloor = (page: Entry, floor: number | null) => (floor === null ? ROOT_FLOOR
  : minFloor(page) + floor);

function iconsOf(rec: Rec, at: Spot): Icon[] {
  const k = RULES.entries[rec.kind];
  const [plain, done] = rec.kind === "song" ? [RULES.songTypes[rec.song ?? 0], RULES.songTypes[rec.song ?? 0]]
    : [k.type ?? 0, k.done];
  if (done === undefined)
    return [[rec.id, plain, at]];
  return [[rec.id, plain, at], [rec.id + D, done, at], ...(k.tick ? [[rec.id + D, RULES.tickType, at] as Icon] : [])];
}

function withGuide(rec: Rec, at: Spot, page: string) {
  rec.w ??= at.map((v) => pyRound(v, SPOT_DIGITS));
  rec.lv ??= pageLevel(page, RULES);
}

export const isChestHeart = (c: Entry) => typeOf(c) === CHEST_HEART;

export function lendBossDoor(pages: Map<string, Entry>, key: string): Door | null {
  const base = normalDungeon(key, RULES), page = pages.get(key), normal = pages.get(base);
  if (base === key || !page || !normal || holders(page).some((h) => entries(h.at, FACILITY).some(isBossRoom)))
    return null;
  const [found] = holders(normal).flatMap((h) => entries(h.at, FACILITY).filter(isBossRoom)
    .map((f) => [h.floor, f] as const));
  if (!found || found[0] === null)
    return null;
  const floor = floorsOf(page)[found[0]];
  if (!floor)
    return null;
  const entry = { ...found[1] };
  floor.Facility = [...entries(floor, FACILITY), entry];
  return { floor: found[0], entry };
}

const landingsKey = (page: string, floor: number | null) => `${page}|${floor}`;

export class Landings {
  readonly #at = new Map<string, { chests: Landing[]; things: Landing[]; grottos: Landing[] }>();

  #of(page: string, floor: number | null) {
    return cached(this.#at, landingsKey(page, floor), () => ({ chests: [], things: [], grottos: [] }));
  }

  constructor(readonly areas: PageAreas, readonly reads: Placements, readonly anchors: (level: string) => Spot[],
    readonly inGrottos: ReadonlySet<string>) {}

  add(m: Made) {
    if (m.row.members || this.inGrottos.has(m.id) || ON_THE_MAPS_LISTS.has(m.row.kind))
      return;
    if (m.row.kind === "grotto") {
      for (const r of placesOf(m.row.at ? [m.row.at] : m.row.ats ?? [], this.reads))
        this.#of(this.areas.pageOf(r.map, r.placed.at), null).grottos.push(landing(m, r, r.placed.at));
    } else if (m.row.at && m.row.by) {
      for (const r of placesOf([m.row.at], this.reads))
        this.#of(r.map, null).things.push(landing(m, r, handSpot(r.placed.at, m.row.by)));
    } else {
      for (const r of m.places)
        this.#land(m, r);
    }
  }

  #land(m: Made, r: Resolved) {
    const areas = this.areas, anchors = this.anchors, level = areas.pages.get(r.map), at = r.placed.at;
    if (!level)
      return;
    if (isDungeon(level)) {
      if (m.row.kind !== "chest")
        this.#of(r.map, dungeonFloor(level, at, r.placed.params[GAME.roomIndex])).things.push(landing(m, r, at));
      return;
    }
    if (m.row.kind === "chest") {
      const page = areas.pageOf(r.map, at);
      if (!areas.far(page, at))
        this.#of(page, null).chests.push(landing(m, r, at));
      return;
    }
    const page = m.row.ownPage ? r.map : areas.pageOf(r.map, at);
    const t = m.row.by ? handSpot(at, m.row.by) : areas.drawnAt(() => anchors(r.map), page, at, m.row.kind);
    if (!areas.far(page, t))
      this.#of(page, null).things.push(landing(m, r, t));
  }

  on(page: string, floor: number | null) {
    const found = this.#at.get(landingsKey(page, floor));
    return { chests: [...found?.chests ?? []].sort(byRow), things: [...found?.things ?? []].sort(byRow),
      grottos: [...found?.grottos ?? []].sort(byRow) };
  }
}

function landing(made: Made, r: Resolved, at: Spot): Landing {
  return { made, at, map: r.map };
}

export class PageMaker {
  readonly #built = new Map<string, Page>();
  readonly #done = new Map<string, Map<number | null, LaidOut>>();
  readonly badges = new Map<Made, string[]>();
  readonly heartIds = new Map<Made, string[]>();

  constructor(readonly pages: ReadonlyMap<string, Entry>, readonly scales: ReadonlyMap<string, number>,
    readonly landings: Landings, readonly index: Index, readonly reads: Placements,
    readonly opened: (m: Made) => boolean, readonly doors: ReadonlyMap<string, Door>) {}

  #note<K, V>(map: Map<K, V[]>, key: K, value: V) {
    const list = map.get(key) ?? [];
    if (!list.includes(value))
      list.push(value);
    map.set(key, list);
  }

  begin(key: string): Holder[] {
    const page = this.pages.get(key) ?? {};
    this.#built.set(key, { list: [], floors: floorsOf(page).map(() => []) });
    this.#done.set(key, new Map());
    return holders(page);
  }

  prepare(key: string, holder: Holder): Prepared {
    const page = this.pages.get(key) ?? {};
    const facs = entries(holder.at, FACILITY), scale = this.scales.get(key) ?? 1, floored = isDungeon(page);
    const ticks: Icon[] = [];
    for (const f of facs) {
      const place = this.index.places.get(nameOf(f));
      if (!place)
        continue;
      prizeHearts(f).forEach((h) => this.#note(this.badges, place, h));
      ticks.push([place.id + D, RULES.entries.place.done ?? 0, spotOf(f)]);
    }
    const icons: [string, ...Icon][] = [];
    const add = (m: Made, at: Spot) => icons.push(...iconsOf(m.rec, at).map((i): [string, ...Icon] => [m.id, ...i]));
    const container = this.index.containers.get(normalDungeon(key, RULES));
    for (const f of facs)
      if (container && isBossRoom(f)) {
        const t = spotOf(f);
        add(container, [t[0] + RULES.containerBesideBoss, t[1], t[2]]);
      }
    const apart = this.#collectibles(holder, facs, scale, add);
    const here = !floored && holder.floor === null ? this.landings.on(key, null)
      : this.landings.on(key, holder.floor);
    const grottos = !floored && holder.floor === null ? here.grottos : [];
    for (const g of grottos)
      if (!placesOf(g.made.row.inside?.stage ?? [], this.reads).some((r) => r.map === g.map))
        add(g.made, g.at);
    const native: Native[] = [];
    for (const { made, at, listedAt } of this.#chests(holder, here.chests, floored))
      if (this.opened(made))
        native.push({ made, at: listedAt ?? at, original: at,
          listed: listedAt !== undefined || holder.floor !== null });
      else
        add(made, at);
    const things = holder.floor === null ? (floored ? [] : here.things) : [...here.things,
      ...(key.endsWith(RULES.masterQuest) ? this.landings.on(normalDungeon(key, RULES), holder.floor).things
        .filter((l) => l.made.row.kind === "song") : [])].sort(byRow);
    for (const t of things)
      add(t.made, t.at);
    const tallied = this.#tallied(grottos.map((g) => g.made));
    const kept = icons.filter(([record]) => !tallied.has(record));
    const fixed: Px[] = facs.map((f) => [spotOf(f), isBossRoom(f) ? RULES.bossPx : RULES.placePx]);
    const kinds: Record<string, string> = {}, drawn: Record<string, Spot> = {}, firsts: [Rec, Spot][] = [];
    for (const [record, , , at] of kept) {
      const m = this.index.byId.get(record);
      if (!m || record in kinds)
        continue;
      kinds[record] = m.row.kind;
      firsts.push([m.rec, at]);
      if (m.row.drawn)
        drawn[record] = handSpot(at, m.row.drawn);
    }
    const groups: Record<string, string> = {};
    for (const [k, g] of this.index.groups)
      if (g.row.members?.every((id) => id in kinds))
        groups[k] = g.id;
    const job: HolderJob = { scale, fixed, native: native.map((n) => ({ at: n.at, listed: n.listed })),
      spread: native.length && holder.floor === null ? { middle: this.#square(key), stepPx: RULES.squarePx[areaOf(key)]
        ?? RULES.nudgePx } : null, icons: kept, kinds, drawn, apart: [...apart], groups };
    return { key, page, holder, facs, ticks, native, job, firsts };
  }

  #collectibles(holder: Holder, facs: Entry[], scale: number, add: (m: Made, at: Spot) => void): Set<string> {
    for (const s of collectSigns(holder.at)) {
      const skull = this.index.skulls.get(instanceIdOf(s));
      if (skull)
        add(skull, spotOf(s));
    }
    const onBadge = new Map<string, Spot>();
    for (const f of facs)
      prizeHearts(f).forEach((x, j) => {
        const t = spotOf(f), right = RULES.badgePx[0] + j * RULES.badgeStepPx[0];
        const up = RULES.badgePx[1] + j * RULES.badgeStepPx[1];
        onBadge.set(x, [t[0] + right / scale, t[1], t[2] - up / scale]);
      });
    const apart = new Set<string>();
    for (const c of collectHearts(holder.at)) {
      const heart = this.heartOf(c), id = instanceIdOf(c);
      if (!heart)
        continue;
      this.#note(this.heartIds, heart, id);
      if (onBadge.has(id))
        apart.add(heart.id);
      add(heart, onBadge.get(id) ?? spotOf(c));
    }
    return apart;
  }

  heartOf(c: Entry): Made | undefined {
    return typeOf(c) === FLAG_HEART ? this.index.heartsByFlag.get(nameOf(c)) : this.index.heartsById.get(actorIdOf(c));
  }

  *#chests(holder: Holder, landed: Landing[], floored: boolean) {
    if (holder.floor !== null) {
      for (const t of entries(holder.at, TBOX)) {
        const made = this.index.chests.get(instanceIdOf(t));
        if (made && made.rec.drop !== RULES.heartPiece)
          yield { made, at: spotOf(t), listedAt: undefined };
      }
      return;
    }
    if (floored)
      return;
    const listed = new Map(entries(holder.at, TBOX).map((t) => [instanceIdOf(t), spotOf(t)]));
    for (const l of landed)
      if (l.made.rec.drop !== RULES.heartPiece)
        yield { made: l.made, at: l.at, listedAt: listed.get(l.made.rec.placement ?? "") };
  }

  #square(key: string): number[] | null {
    const s = RULES.squares[key];
    const [r] = s ? placesOf([s.at], this.reads) : [];
    return r && s ? [pyRound(r.placed.at[0] + s.by[0], HAND_DIGITS), pyRound(r.placed.at[2] + s.by[1], HAND_DIGITS)]
      : null;
  }

  #tallied(grottos: Made[]): Set<string> {
    const tallied = new Set<string>(), bought = new Set<string>();
    for (const g of grottos)
      for (const p of g.row.prizes ?? []) {
        if ("buy" in p)
          bought.add(p.buy);
        else if (p.rec && RULES.tallied.includes(this.index.byId.get(p.rec)?.row.kind ?? ""))
          tallied.add(p.rec);
      }
    for (const h of this.index.heartsByFlag.values())
      if (bought.has(h.row.flag ?? ""))
        tallied.add(h.id);
    return tallied;
  }

  #number(entry: string): number | undefined {
    const m = this.index.byId.get(entry);
    if (m)
      return m.rec.ix;
    const ix = entry.endsWith(D) ? this.index.byId.get(entry.slice(0, -D.length))?.rec.ix : undefined;
    return ix === undefined ? undefined : ix + 1;
  }

  #begun(key: string): Page {
    const entry = this.#built.get(key);
    if (!entry)
      throw new Error(`the page ${key} was not begun`);
    return entry;
  }

  finish(p: Prepared, layout: HolderLayout) {
    const entry = this.#begun(p.key), floor = p.holder.floor, floorValue = holderFloor(p.page, floor);
    const chests: TableSpot[] = [];
    p.native.forEach((n, i) => {
      n.made.rec.tb = 1;
      withGuide(n.made.rec, n.original, p.key);
      (entry.chests ??= []).push([n.made.id, ...spot(layout.native[i]), ...(floor === null ? [] : [floor])] as
        [string, number, number]);
      if (!n.listed && n.made.rec.placement)
        chests.push({ id: n.made.rec.placement, at: layout.native[i], floor: floorValue });
    });
    for (const [rec, spotAt] of p.firsts)
      withGuide(rec, spotAt, p.key);
    for (const [group, middle] of layout.middles) {
      const g = this.index.byId.get(group);
      if (!g)
        throw new Error(`the layout made ${group}, a group the table does not have`);
      withGuide(g.rec, middle, p.key);
    }
    const icons = [...layout.icons, ...p.ticks], tickTypes = [RULES.entries.place.done, RULES.tickType];
    const listed = [...p.facs.map(placeEntry), ...icons.map(([id]) => id)];
    if (floor === null)
      entry.list = listed;
    else
      entry.floors[floor] = listed;
    const renames = p.facs.flatMap((f): [string, number][] => {
      const ix = this.index.places.get(nameOf(f))?.rec.ix;
      return ix === undefined || isBossRoom(f) ? [] : [[nameOf(f), ix]];
    });
    this.#done.get(p.key)?.set(floor, {
      spots: [...p.facs.map((f) => spot(spotOf(f))), ...icons.map(([, , iconAt]) => spot(iconAt))],
      ticks: new Set(icons.flatMap(([, type], j) => (tickTypes.includes(type) ? [p.facs.length + j] : []))),
      badges: this.#badges(p), renames, chests,
      places: icons.map(([id, type, iconAt]) => ({ number: this.#number(id), type, floor: floorValue, x: iconAt[0],
        z: iconAt[2] })),
    });
    this.#collected(p, entry);
  }

  #badges(p: Prepared): LaidOut["badges"] {
    const byId = new Map(collectHearts(p.holder.at).map((c) => [instanceIdOf(c), c]));
    return p.facs.flatMap((f, j) => prizeHearts(f).flatMap((x, inRow) => {
      const c = byId.get(x), heart = c ? this.heartOf(c) : undefined;
      return heart ? [[heart.id, j, inRow] as [string, number, number]] : [];
    }));
  }

  #collected(p: Prepared, entry: Page) {
    const collect = [
      ...collectSigns(p.holder.at).flatMap((s) => {
        const skull = this.index.skulls.get(instanceIdOf(s));
        return skull ? [[skull.id, ...spot(spotOf(s))]] : [];
      }),
      ...collectHearts(p.holder.at).flatMap((c) => {
        const heart = this.heartOf(c);
        return heart ? [[heart.id, ...spot(spotOf(c))]] : [];
      })] as [string, number, number][];
    if (p.holder.floor === null) {
      if (!isDungeon(p.page))
        entry.collect = collect;
      return;
    }
    (entry.collect ??= []).push(...collect.map((c): [string, number, number, number] => [...c, p.holder.floor ?? 0]));
  }

  #laidOut(key: string, floor: number | null): LaidOut {
    const done = this.#done.get(key)?.get(floor);
    if (!done)
      throw new Error(`the page ${key}'s ${floor === null ? "root" : `floor ${floor}`} was not laid out`);
    return done;
  }

  page(key: string): Page {
    const entry = this.#begun(key), slots = pageSlots(entry);
    entry.pos = slots.map(([, floor, j]) => this.#laidOut(key, floor).spots[j]);
    const ticks = slots.flatMap(([, floor, j], i) => (this.#laidOut(key, floor).ticks.has(j) ? [i] : []));
    if (ticks.length)
      entry.ticks = ticks;
    const slotOf = (j: number) => slots.findIndex(([, floor, k]) => floor === null && k === j);
    const badges = entry.floors.length ? [] : this.#laidOut(key, null).badges
      .map(([heart, j, inRow]): [string, number, number] => [heart, slotOf(j), inRow]);
    if (badges.length)
      entry.badges = badges;
    return entry;
  }

  table(key: string, smallestId: string): TablePage {
    const page = this.pages.get(key) ?? {};
    const [root, ...floors] = holders(page), order = [...floors, root], loaded = order.map((h) => h.at);
    const door = this.doors.get(key);
    return {
      key,
      gamePlaces: loaded.flatMap((h) => entries(h, FACILITY).filter((f) => !isBossRoom(f)).map(nameOf)),
      gameChests: loaded.reduce((n, h) => n + entries(h, TBOX).length, 0),
      smallestId,
      renames: [...new Map(order.flatMap((h) => this.#laidOut(key, h.floor).renames))],
      boss: door ? { id: instanceIdOf(door.entry), at: spotOf(door.entry), floor: holderFloor(page, door.floor) }
        : null,
      chests: order.flatMap((h) => this.#laidOut(key, h.floor).chests),
      places: order.flatMap((h) => this.#laidOut(key, h.floor).places),
    };
  }
}
