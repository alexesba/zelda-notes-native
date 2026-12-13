import { read } from "longshot/content";
import romfs from "longshot/romfs";
import { cached } from "../cached.ts";
import { orIfRefused, warnOnce, whenRefused } from "../log.ts";
import { Byml } from "./byml.ts";
import { ChangeHash } from "./hash.ts";
import { isEntry } from "./mapparam.ts";
import { sarcFiles } from "./sarc.ts";
import { inSteps, turn, turnAlone } from "./steps.ts";
import { GAME } from "./table.ts";

type Pack = { shownAs: string | null; bundles: string[] };
type Queue = { most: number; running: number; waiting: (() => void)[] };
export type Probes = { names: Map<string, string | undefined>; persons: Map<string, string | undefined>;
  packNames: Map<string, string[]> };
type PackNames = Readonly<Record<string, readonly string[]>>;
export type Probed = { items: string[]; people: string[]; packNames?: PackNames };

const PROBES_AT_ONCE = 4;
const PACKS_AT_ONCE = 2;
const STARTED_A_STEP = 8, DIGESTED_A_STEP = 10;
const ADULT = /adult/gi, CHILD = /child/gi;
const COMPONENTS = "Components", NAME_REF = "ActorNameRef", BUNDLE_ACTOR = "BundleActor";

const refName = (path: unknown) => String(path ?? "").split("/").at(-1)?.split(".")[0] ?? "";

export function inGame(path: string, refused = () => {}): boolean {
  return orIfRefused(() => romfs.size(path) !== null, (e) => {
    warnOnce("romfs.size", `the game's files can't be looked up (${path})`, e);
    refused();
    return false;
  });
}

async function inTurn<T>(queue: Queue, run: () => Promise<T>): Promise<T> {
  if (queue.running >= queue.most)
    await new Promise<void>((go) => queue.waiting.push(go));
  queue.running++;
  try {
    return await run();
  } finally {
    queue.running--;
    queue.waiting.shift()?.();
  }
}

export class Labels {
  readonly #icons = new Map<string, boolean>();
  readonly #packs = new Map<string, Promise<Pack | null>>();
  readonly #labels = new Map<string, Promise<boolean>>();
  readonly #texts: Queue = { most: PROBES_AT_ONCE, running: 0, waiting: [] };
  readonly #packLoads: Queue = { most: PACKS_AT_ONCE, running: 0, waiting: [] };
  #refused = false;
  readonly #wasRefused = () => {
    this.#refused = true;
  };

  get refused(): boolean {
    return this.#refused;
  }

  #refusedOnce<T>(what: string, otherwise: T) {
    return whenRefused((e) => {
      this.#wasRefused();
      warnOnce(what, `${what} can't be read`, e);
      return otherwise;
    });
  }

  #inGame(path: string): boolean {
    return inGame(path, this.#wasRefused);
  }

  #hasIcon(name: string): boolean {
    return cached(this.#icons, name, () => this.#inGame(`${GAME.itemIcon[0]}${name}${GAME.itemIcon[1]}`));
  }

  #readPack(actor: string): Promise<Pack | null> {
    const path = `${GAME.actorPack[0]}${actor}${GAME.actorPack[1]}`;
    if (!this.#inGame(path))
      return Promise.resolve(null);
    return inTurn(this.#packLoads, () => romfs.load(path, { zstd: true, dictionary: GAME.packDictionary }))
      .then(async (bytes) => {
        await turnAlone();
        const files = sarcFiles(bytes);
        await turn();
        const own = files.get(`${GAME.actorParam[0]}${actor}${GAME.actorParam[1]}`);
        const shown = own ? new Byml(own()).get(COMPONENTS) : null;
        await turn();
        const bundles = [...files].filter(([name]) => name.includes(GAME.bundles[0]) && name.endsWith(GAME.bundles[1]))
          .map(([, data]) => refName(new Byml(data()).get(BUNDLE_ACTOR)));
        return { shownAs: own ? refName(isEntry(shown) ? shown[NAME_REF] : "") : null, bundles };
      }, this.#refusedOnce(`the pack of ${actor}`, null));
  }

  #pack(actor: string): Promise<Pack | null> {
    return cached(this.#packs, actor, () => this.#readPack(actor));
  }

  hasLabel(file: string, label: string): Promise<boolean> {
    return cached(this.#labels, `${file}|${label}`, () => inTurn(this.#texts, () => read.text(file, label))
      .then((v) => v !== null, this.#refusedOnce(`the game's text ${label}`, false)));
  }

  async picture(item: string): Promise<string | undefined> {
    if (!item || this.#hasIcon(item))
      return item || undefined;
    const pack = await this.#pack(item);
    if (!pack)
      return undefined;
    if (pack.shownAs !== null && this.#hasIcon(pack.shownAs))
      return pack.shownAs;
    return pack.bundles.find((b) => this.#hasIcon(b));
  }

  async firstNamed(candidates: readonly string[]): Promise<string | undefined> {
    for (const c of candidates)
      if (await this.hasLabel(GAME.pouch, `${c}${GAME.nameSuffix}`))
        return c;
    return undefined;
  }

  async packNames(item: string): Promise<string[]> {
    const pack = await this.#pack(item);
    return pack ? [...(pack.shownAs === null ? [] : [pack.shownAs]), ...pack.bundles] : [];
  }

  async #person(base: string): Promise<string | undefined> {
    for (const age of GAME.ageSuffixes)
      if (await this.hasLabel(GAME.npc, `${base}${age}${GAME.nameSuffix}`))
        return `${base}${age}`;
    return undefined;
  }

  async personOf(actor: string): Promise<string | undefined> {
    for (const v of [actor, actor.replace(ADULT, "child"), actor.replace(CHILD, "adult")]) {
      const parts = v.split("_");
      while (parts.length && !(await this.#person(parts.join("_"))))
        parts.pop();
      if (parts.length > 1)
        return this.#person(parts.join("_"));
    }
    return undefined;
  }
}

async function started<T>(items: Iterable<T>, start: (item: T) => Promise<unknown>): Promise<unknown[]> {
  const work: Promise<unknown>[] = [];
  for (const item of items) {
    if (work.length % STARTED_A_STEP === 0)
      await turn();
    const going = start(item);
    going.catch(() => {});
    work.push(going);
  }
  return Promise.all(work);
}

export async function picturesOf(labels: Labels, items: Iterable<string>, into: Map<string, string | undefined>) {
  await started(items, async (item) => into.set(item, await labels.picture(item)));
}

export const noProbes = (): Probes => ({ names: new Map(), persons: new Map(), packNames: new Map() });

async function nameOf(labels: Labels, item: string, into: Probes, kept?: PackNames): Promise<string | undefined> {
  if (kept)
    return labels.firstNamed([item, ...kept[item] ?? []]);
  if (await labels.firstNamed([item]))
    return item;
  const packNames = await labels.packNames(item);
  if (packNames.length)
    into.packNames.set(item, packNames);
  return labels.firstNamed(packNames);
}

export async function probe(labels: Labels, items: Iterable<string>, people: Iterable<string>, into: Probes,
  kept?: PackNames): Promise<Probes> {
  await Promise.all([started(items, async (item) => into.names.set(item, await nameOf(labels, item, into, kept))),
    started(people, async (actor) => into.persons.set(actor, await labels.personOf(actor)))]);
  return into;
}

export async function probesDigest(p: Probes, probed: Probed): Promise<string> {
  const hash = new ChangeHash();
  for (const [found, keys] of [[p.names, probed.items], [p.persons, probed.people]] as const) {
    await turn();
    await inSteps(keys, (key) => hash.text(`${key}\t${found.get(key) ?? ""}\n`), DIGESTED_A_STEP);
  }
  return hash.value;
}

const sortedKeys = (map: ReadonlyMap<string, unknown>) => [...map.keys()].sort();

export const probedOf = (p: Probes): Probed => ({ items: sortedKeys(p.names), people: sortedKeys(p.persons),
  packNames: Object.fromEntries(p.packNames) });
