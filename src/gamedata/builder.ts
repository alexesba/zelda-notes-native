import { cached } from "../cached.ts";
import type { Data, NameSection, Page, Prize, Version } from "../data.ts";
import { debug, warn, whenRefused } from "../log.ts";
import { fromBase64 } from "./base64.ts";
import { Byml } from "./byml.ts";
import { Labels, noProbes, picturesOf, probe, type Probes } from "./labels.ts";
import { groupKey, layOut } from "./layout.ts";
import { actorIdOf, collectHearts, entries, type Entry, floorHeights, holders, instanceIdOf, isDungeon, listOf,
  mapParamPages, minFloor, survey, type Survey } from "./mapparam.ts";
import type { FromBuilder, Stage, ToBuilder } from "./messages.ts";
import { fileFloat, pyRound } from "./numbers.ts";
import { areaOf, normalDungeon, PageAreas, pageLevel } from "./page-areas.ts";
import { type Index, isChestHeart, Landings, lendBossDoor, PageMaker } from "./pages.ts";
import { Placements } from "./placements.ts";
import { PlacementReads } from "./reads.ts";
import { chestFacts, countsOf, levelsOf, Made, openedFlag, placesOf, refsOf, type Stock, stockOf, wantReads,
  wantSquares, waresOf } from "./records.ts";
import { entryRef, ranked, sortedIds } from "./references.ts";
import { CAPTURES, MENUS, Scales } from "./scales.ts";
import { AREAS, GAME, ROWS, RULES, type RowPrize, type Spot } from "./table.ts";

type Named = { pictures: Map<string, string | undefined>; names: Map<string, string | undefined>;
  persons: Map<string, string | undefined> };
type Answers = { flags: boolean[]; go: true };
type Built = { data: Data; complete: boolean };
type Ask = (question: FromBuilder) => Promise<ToBuilder>;
type Progress = (stage: Stage, share: number) => void;

const PLACED_KINDS = ["skull", "heart", "chest", "silver", "container"];
const REWARD = new RegExp(RULES.reward), PRIZE_STOCK = new RegExp(RULES.prizeStock);
const PAGES_A_TURN = 8, RECORDS_A_MESSAGE = 40, PAGES_A_MESSAGE = 4, PROGRESS_STEPS = 50;

export class BuildInputs {
  readonly placements = new Placements();
  readonly #files = new Map<string, Uint8Array<ArrayBuffer>>();
  readonly filesIn: Promise<void>;
  #allIn = () => {};
  #complete = true;

  constructor() {
    this.filesIn = new Promise((go) => {
      this.#allIn = go;
    });
  }

  get complete(): boolean {
    return this.#complete;
  }

  refused(what: string): (e: unknown) => void {
    return whenRefused((e) => {
      warn(`${what} can't be read`, e);
      this.#complete = false;
    });
  }

  file(path: string, float?: (x: number) => number): Byml | null {
    const bytes = this.#files.get(path);
    return bytes ? new Byml(bytes.buffer, float) : null;
  }

  take(m: Extract<ToBuilder, { file: string }>) {
    fromBase64(m.bytes, cached(this.#files, m.file, () => new Uint8Array(m.size)), m.at);
  }

  filesSent() {
    this.#allIn();
  }
}

async function answer<K extends keyof Answers>(ask: Ask, question: FromBuilder, key: K): Promise<Answers[K]> {
  const reply = await ask(question);
  if (!(key in reply))
    throw new Error(`the map data builder asked for ${key} and was answered ${Object.keys(reply).join(", ")}`);
  return (reply as Answers)[key];
}


class Resolver {
  readonly #listed = new Map<string, string[]>();

  constructor(readonly reads: Placements, readonly pages: ReadonlyMap<string, Entry>) {}

  #idsListed(page: string, list: string): string[] {
    return cached(this.#listed, `${page}/${list}`, () => {
      const at = this.pages.get(page);
      return at ? sortedIds(holders(at).flatMap((h) => entries(h.at, list)).map(instanceIdOf)) : [];
    });
  }

  resolve(m: Made): boolean {
    const refs = refsOf(m.row), entry = m.row.ref ? entryRef(m.row.ref) : null;
    m.places = placesOf(refs, this.reads);
    const placement = m.places[0]?.placed.id ?? (entry ? ranked(this.#idsListed(entry.page, entry.list), entry.rank)
      : undefined);
    if (placement && PLACED_KINDS.includes(m.row.kind))
      m.rec.placement = placement;
    if (m.row.kind === "chest" && !m.row.members)
      chestFacts(m);
    return !refs.length || !!placement;
  }
}

function pageScales(scales: Scales, pages: ReadonlyMap<string, Entry>, surveys: ReadonlyMap<string, Survey>):
  Map<string, number> {
  const scaleOf = new Map<string, number>(), left: string[] = [];
  for (const key of [...pages.keys()].sort()) {
    const scale = scales.of(key, pages.get(key) ?? {}, surveys.get(key)?.points ?? new Float64Array());
    if (scale === null)
      left.push(key);
    else
      scaleOf.set(key, scale);
  }
  if (left.length)
    warn(`no map capture names ${left.join(", ")}, and none is left of its kind: left out`);
  return scaleOf;
}

function indexOf(made: readonly Made[]): Index {
  const index: Index = { skulls: new Map(), heartsById: new Map(), heartsByFlag: new Map(), chests: new Map(),
    places: new Map(), containers: new Map(), groups: new Map(), byId: new Map() };
  for (const m of made) {
    index.byId.set(m.id, m);
    const id = m.rec.placement;
    if (m.row.members)
      index.groups.set(groupKey(m.row.kind, m.row.members), m);
    else if (m.row.kind === "skull" && id)
      index.skulls.set(id, m);
    else if (m.row.kind === "heart" && id)
      index.heartsById.set(id, m);
    else if (m.row.kind === "heart" && m.row.flag)
      index.heartsByFlag.set(m.row.flag, m);
    else if (m.row.kind === "chest" && id)
      index.chests.set(id, m);
    else if (m.row.kind === "place" && m.row.flag)
      index.places.set(m.row.flag, m);
    else if (m.row.kind === "container")
      levelsOf(m.row).forEach((level) => index.containers.set(level, m));
  }
  return index;
}

function itemsOf(m: Made, reads: Placements, bottled: ReadonlyMap<Made, Stock[]>, items: Set<string>) {
  const add = (item: string | undefined) => {
    if (item)
      items.add(item);
  };
  const addStock = (s: Stock) => [s.item, s.or?.item].forEach(add);
  [m.rec.drop, m.rec.instead?.has, m.rec.instead?.item].forEach(add);
  (m.row.prizes ?? []).forEach((p) => add("item" in p ? p.item : undefined));
  stockOf(m.places[0]?.placed, m.row).forEach(addStock);
  bottled.get(m)?.forEach(addStock);
  for (const v of m.row.shop ?? [])
    [...(v.stock ?? []), ...waresOf(v, reads).map((w) => w.item)].forEach(add);
  Object.keys(m.row.inside ?? {}).filter((k) => k.startsWith(GAME.rupee)).forEach(add);
}

function picked(source: object, keys: readonly string[]): Prize {
  return Object.fromEntries(Object.entries(source).filter(([k]) => keys.includes(k))) as Prize;
}

class Finisher {
  readonly #hearts = new Map<string, string>();

  constructor(readonly found: Named, readonly reads: Placements, readonly index: Index, readonly maker: PageMaker,
    readonly bottled: ReadonlyMap<Made, Stock[]>, readonly opened: ReadonlySet<Made>) {
    for (const [m, ids] of maker.heartIds)
      if (!m.row.members)
        [...ids, m.rec.placement].forEach((id) => id && this.#hearts.set(id, m.id));
  }

  pic(item: string): { pic?: string } {
    const p = this.found.pictures.get(item);
    return p ? { pic: p } : {};
  }

  #withPicture(p: RowPrize): Prize {
    return "item" in p && p.item && !p.note ? { ...p, ...this.pic(p.item) } : { ...p } as Prize;
  }

  #stockPrizes(stock: readonly Stock[]): Prize[] {
    return stock.map((s) => picked({ ...s, ...this.pic(s.item), ...(s.or ? { or: { ...s.or, ...this.pic(s.or.item) } }
      : {}) }, ["item", "pic", "flag", "fewest", "or"]));
  }

  #grottoPrizes(m: Made): Prize[] {
    return (m.row.prizes ?? []).flatMap((p) => {
      if (!("buy" in p))
        return [this.#withPicture(p)];
      for (const s of m.row.scrubs ?? []) {
        const seller = this.index.byId.get(s.rec);
        const sold = stockOf(seller?.places[0]?.placed, seller?.row ?? {}).find((it) => it.flag === p.buy);
        if (sold)
          return [{ item: sold.item, ...this.pic(sold.item), flag: p.buy, stock: 1 } as Prize];
      }
      return [];
    });
  }

  #shop(m: Made): Version[] {
    const ware = (it: string, sold = false) => ({ item: it, name: this.found.names.get(it) ?? it, ...this.pic(it),
      ...(sold ? { sold: true } : {}) });
    return (m.row.shop ?? []).map((v) => ({ pages: v.pages,
      ...(v.when === undefined ? {} : { when: v.when, not: !!v.not, exp: !!v.exp }),
      items: v.stock ? v.stock.map((it) => ware(it)) : waresOf(v, this.reads).map((w) => ware(w.item, w.sold)) }));
  }

  #placePrizes(m: Made): Prize[] {
    const prizes = (m.row.prizes ?? []).map((p) => this.#withPicture(p)), sold: string[] = [];
    for (const it of (m.rec.shop ?? []).flatMap((v) => v.items))
      if (PRIZE_STOCK.test(it.name) && !sold.includes(it.name)) {
        sold.push(it.name);
        prizes.push({ item: it.name, ...(it.pic ? { pic: it.pic } : {}), flag: `${GAME.itemFlag}${it.name}`,
          stock: 1 });
      }
    prizes.push(...(this.maker.badges.get(m) ?? []).flatMap((b) => (this.#hearts.has(b)
      ? [{ rec: this.#hearts.get(b) }] : [])));
    const order = (p: Prize) => {
      const n = REWARD.exec(p.flag ?? "");
      return n ? Number(n[1]) : RULES.unnumberedLast;
    };
    return prizes.some((p) => REWARD.test(p.flag ?? "")) ? prizes.sort((a, b) => order(a) - order(b)) : prizes;
  }

  finish(m: Made) {
    const rec = m.rec, kind = m.row.kind;
    if (rec.drop)
      Object.assign(rec, this.pic(rec.drop));
    if (rec.instead)
      Object.assign(rec.instead, this.pic(rec.instead.item));
    if (this.opened.has(m) && rec.placement)
      rec.opened = openedFlag(rec.placement);
    if (kind === "grotto")
      rec.counts = countsOf(m.row, this.reads);
    if (kind === "place" && m.row.shop)
      rec.shop = this.#shop(m);
    const prizes = kind === "place" ? this.#placePrizes(m) : kind === "grotto" ? this.#grottoPrizes(m)
      : kind === "scrub" ? this.#stockPrizes(stockOf(m.places[0]?.placed, m.row))
        : (m.row.prizes ?? []).map((p) => ({ ...p }) as Prize);
    if (prizes.length)
      rec.prizes = prizes;
    if (m.row.bottle)
      rec.bottle = { flags: m.row.bottle.flags,
        prizes: (this.bottled.get(m) ?? []).map((s) => picked({ ...s, ...this.pic(s.item) }, ["item", "pic"])) };
    if (kind === "gift" && this.found.persons.get(m.places[0]?.placed.actor ?? ""))
      rec.who = 1;
  }
}

function namedItems(made: readonly Made[]): Set<string> {
  const named = new Set<string>();
  for (const { rec: r } of made) {
    for (const i of [r.drop, r.instead?.has, r.instead?.item])
      if (i)
        named.add(i);
    for (const p of r.prizes ?? []) {
      if (p.item && !GAME.ownNames.includes(p.item))
        named.add(p.item);
      if (p.or)
        named.add(p.or.item);
    }
    Object.keys(r.counts ?? {}).filter((k) => k.startsWith(GAME.rupee)).forEach((k) => named.add(k));
  }
  return named;
}

function nameSections(made: readonly Made[], named: ReadonlySet<string>, found: Named): Record<string, NameSection> {
  const stock = new Set<string>(), who: Record<string, string> = {};
  const label = (n: string) => `${n}${GAME.nameSuffix}`;
  for (const m of made) {
    (m.rec.shop ?? []).flatMap((v) => v.items).filter((it) => found.names.get(it.item) !== undefined)
      .forEach((it) => stock.add(it.name));
    const person = m.rec.who ? found.persons.get(m.places[0]?.placed.actor ?? "") : undefined;
    if (person)
      who[m.id] = label(person);
  }
  const sorted = [...named].sort(), missing = sorted.filter((it) => found.names.get(it) === undefined);
  if (missing.length)
    warn(`no name in the game's messages for ${missing.join(", ")}`);
  return {
    "map.stock": { file: GAME.pouch, labels: Object.fromEntries([...stock].sort().map((n) => [n, label(n)])) },
    "map.items": { file: GAME.pouch, labels: Object.fromEntries(sorted.flatMap((it) => {
      const n = found.names.get(it);
      return n === undefined ? [] : [[it, label(n)]];
    })) },
    "map.who": { file: GAME.npc, labels: who },
  };
}

function compassOf(key: string, page: Entry): string | undefined {
  const dungeon = isDungeon(page) ? normalDungeon(key, RULES)
    : Object.entries(AREAS.compassOf).find(([part]) => key.includes(part))?.[1];
  return dungeon === undefined ? undefined : `${AREAS.compass[0]}${dungeon}${AREAS.compass[1]}`;
}

function details(key: string, entry: Page, page: Entry, hasFlag: (name: string) => boolean) {
  const area = areaOf(key), normal = normalDungeon(key, RULES), compass = compassOf(key, page);
  if (area in AREAS.regions)
    entry.rg = AREAS.regions[area];
  entry.lv = pageLevel(key, RULES);
  if (isDungeon(page)) {
    entry.ys = floorHeights(page).map((y) => pyRound(y, 1));
    entry.low = minFloor(page);
  }
  if (normal in AREAS.bosses)
    entry.boss = AREAS.bosses[normal];
  if (compass && hasFlag(compass))
    entry.compass = compass;
}

function chestsMaybeOpened(made: readonly Made[], pages: ReadonlyMap<string, Entry>, keys: readonly string[]): Made[] {
  const chestHearts = new Map<string, boolean>();
  for (const key of keys)
    for (const h of holders(pages.get(key) ?? {}))
      for (const c of collectHearts(h.at))
        if (!chestHearts.has(actorIdOf(c)))
          chestHearts.set(actorIdOf(c), isChestHeart(c));
  return made.filter((m) => m.rec.placement && m.places.length && (m.row.kind === "chest"
    || (m.row.kind === "heart" && chestHearts.get(m.rec.placement))));
}

async function laidOut(maker: PageMaker, keys: readonly string[], ask: Ask, progress: Progress) {
  for (const [i, key] of keys.entries()) {
    for (const holder of maker.begin(key)) {
      const p = maker.prepare(key, holder);
      maker.finish(p, layOut(p.job, RULES));
    }
    progress("layout", (i + 1) / keys.length);
    if ((i + 1) % PAGES_A_TURN === 0)
      await answer(ask, { pause: true }, "go");
  }
}

async function reachedFlags(ask: Ask, names: readonly string[]): Promise<(name: string) => boolean> {
  const exist = await answer(ask, { askFlags: [...names] }, "flags");
  const known = new Set(names.filter((_, i) => exist[i]));
  return (name) => known.has(name);
}

function reporter(stage: Stage, progress: Progress): (share: number) => void {
  let shown = -1;
  return (share) => {
    const step = Math.floor(share * PROGRESS_STEPS);
    if (step !== shown) {
      shown = step;
      progress(stage, share);
    }
  };
}

async function readPlacements(inputs: BuildInputs, progress: Progress) {
  const reads = new PlacementReads(), report = reporter("reads", progress);
  for (const row of ROWS)
    wantReads(row, reads);
  wantSquares(reads);
  await reads.read((a) => {
    if (a.refusal !== undefined)
      inputs.refused(`the placements ${a.key}`)(a.refusal);
    inputs.placements.take(a.key, a.raws);
    report(reads.progress);
  });
}

async function named(items: ReadonlySet<string>, people: readonly string[], progress: Progress):
  Promise<{ found: Named; labels: Labels }> {
  const labels = new Labels(), probes: Probes = noProbes(), pictures = new Map<string, string | undefined>();
  const all = 2 * items.size + new Set(people).size, report = reporter("labels", progress);
  let done = 0;
  const settled = () => report(all ? ++done / all : 1);
  await Promise.all([probe(labels, items, people, probes, settled), picturesOf(labels, items, pictures, settled)]);
  return { found: { pictures, names: probes.names, persons: probes.persons }, labels };
}

export async function delivered({ data, complete }: Built, ask: Ask, progress: Progress): Promise<FromBuilder> {
  const { records, pages, names } = data, keys = Object.keys(pages);
  const parts = Math.ceil(records.length / RECORDS_A_MESSAGE) + Math.ceil(keys.length / PAGES_A_MESSAGE);
  let part = 0;
  const deliver = (message: FromBuilder) => {
    progress("delivery", part++ / parts);
    return answer(ask, message, "go");
  };
  while (records.length)
    await deliver({ records: records.splice(0, RECORDS_A_MESSAGE) });
  while (keys.length) {
    const sent = keys.splice(0, PAGES_A_MESSAGE);
    await deliver({ pages: sent.map((key) => [key, pages[key]]) });
    sent.forEach((key) => delete pages[key]);
  }
  return { done: names, complete };
}

export async function built(inputs: BuildInputs, ask: Ask, progress: Progress): Promise<Built> {
  await readPlacements(inputs, progress);
  await inputs.filesIn;
  progress("build", 0);
  const reads = inputs.placements, pages = mapParamPages([inputs.file(GAME.mapParam, fileFloat)]);
  if (!pages.size)
    throw new Error("the game's MapParam can't be read: no map data");
  const made = ROWS.map((row, i) => new Made(row, i));
  const surveys = new Map([...pages].map(([key, page]) => [key, survey(page)] as const));
  const captures = listOf(inputs.file(GAME.captures), CAPTURES), menus = listOf(inputs.file(GAME.menus), MENUS);
  const scaleOf = pageScales(new Scales(captures, menus, RULES), pages, surveys);
  const keys = [...scaleOf.keys()], resolver = new Resolver(reads, pages);
  const lost: string[] = [];
  for (const m of made)
    if (!resolver.resolve(m))
      lost.push(m.id);
  if (lost.length)
    warn(`the game's map data lacks what ${lost.length} records name, left out: ${lost.join(", ")}`);
  const kept = made.filter((m) => !lost.includes(m.id)), index = indexOf(kept);
  const bottled = new Map<Made, Stock[]>(), items = new Set<string>();
  for (const m of kept) {
    const [other] = placesOf([m.row.bottle?.ref], reads);
    if (other)
      bottled.set(m, stockOf(other.placed, {}));
  }
  kept.forEach((m) => itemsOf(m, reads, bottled, items));
  const givers = kept.flatMap((m) => (m.row.kind === "gift" && m.places[0] ? [m.places[0].placed.actor] : []));
  const maybeOpened = chestsMaybeOpened(kept, pages, keys);
  const compasses = keys.flatMap((key) => compassOf(key, pages.get(key) ?? {}) ?? []);
  const hasFlag = await reachedFlags(ask, [...new Set([...compasses,
    ...maybeOpened.map((m) => openedFlag(m.rec.placement ?? ""))])]);
  const opened = new Set(maybeOpened.filter((m) => hasFlag(openedFlag(m.rec.placement ?? ""))));
  keys.forEach((key) => lendBossDoor(pages, key));
  const areas = new PageAreas(new Map([...pages].filter(([key]) => !key.endsWith(RULES.masterQuest))), surveys,
    RULES);
  const anchors = (level: string) => reads.ofActor(level, RULES.warpAnchor).map((p): Spot => p.at);
  const inGrottos = new Set(kept.flatMap((m) => [...(m.row.prizes ?? []).flatMap((p) => ("rec" in p && p.rec
    && index.byId.get(p.rec)?.row.kind === "chest" ? [p.rec] : [])), ...(m.row.scrubs ?? []).map((s) => s.rec)]));
  const landings = new Landings(areas, reads, anchors, inGrottos);
  kept.forEach((m) => landings.add(m));
  const maker = new PageMaker(pages, scaleOf, landings, index, reads, (m) => opened.has(m));
  await laidOut(maker, keys, ask, progress);
  const builtPages: Record<string, Page> = {};
  for (const key of keys) {
    builtPages[key] = maker.page(key);
    details(key, builtPages[key], pages.get(key) ?? {}, hasFlag);
  }
  const { found, labels } = await named(items, givers, progress);
  const finisher = new Finisher(found, reads, index, maker, bottled, opened);
  kept.forEach((m) => finisher.finish(m));
  const shownNames = namedItems(kept);
  await probe(labels, [...shownNames].filter((it) => !found.names.has(it)), [], { names: found.names,
    persons: new Map() }, () => {});
  const names = nameSections(kept, shownNames, found);
  debug(`the game's map data read: ${kept.length} records, ${keys.length} pages`);
  return { data: { records: kept.map((m) => m.rec), pages: builtPages, names },
    complete: inputs.complete && !labels.refused };
}
