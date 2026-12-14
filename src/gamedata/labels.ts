import { read } from "longshot/content";
import { cached } from "../cached.ts";
import { warnOnce, whenRefused } from "../log.ts";
import { GAME } from "./table.ts";

type Item = Awaited<ReturnType<typeof read.item>>;
type Queue = { most: number; running: number; waiting: (() => void)[] };
export type Probes = { names: Map<string, string | undefined>; persons: Map<string, string | undefined> };

const TEXTS_AT_ONCE = 4, ITEMS_AT_ONCE = 4;
const ADULT = /adult/gi, CHILD = /child/gi;
const ACTOR_FILE = /^\??Work\/Actor\/(\w+)\.engine__actor__ActorParam\.gyml$/;

const actorOf = (reference: string) => ACTOR_FILE.exec(reference)?.[1] ?? reference;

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
  readonly #items = new Map<string, Promise<Item>>();
  readonly #labels = new Map<string, Promise<boolean>>();
  readonly #texts: Queue = { most: TEXTS_AT_ONCE, running: 0, waiting: [] };
  readonly #itemReads: Queue = { most: ITEMS_AT_ONCE, running: 0, waiting: [] };
  #refused = false;

  get refused(): boolean {
    return this.#refused;
  }

  #refusedOnce<T>(what: string, otherwise: T) {
    return whenRefused((e) => {
      this.#refused = true;
      warnOnce(what, `${what} can't be read`, e);
      return otherwise;
    });
  }

  #item(actor: string): Promise<Item> {
    return cached(this.#items, actor, () => inTurn(this.#itemReads, () => read.item(actor))
      .then((it) => it && { ...it, bundle: it.bundle.map(actorOf) })
      .catch(this.#refusedOnce(`the item ${actor}`, null)));
  }

  hasLabel(file: string, label: string): Promise<boolean> {
    return cached(this.#labels, `${file}|${label}`, () => inTurn(this.#texts, () => read.text(file, label))
      .then((v) => v !== null, this.#refusedOnce(`the game's text ${label}`, false)));
  }

  async picture(item: string): Promise<string | undefined> {
    const own = item ? await this.#item(item) : null;
    if (!own)
      return undefined;
    if (own.icon)
      return own.icon;
    for (const b of own.bundle)
      if ((await this.#item(b))?.icon === b)
        return b;
    return undefined;
  }

  async firstNamed(candidates: readonly string[]): Promise<string | undefined> {
    for (const c of candidates)
      if (await this.hasLabel(GAME.pouch, `${c}${GAME.nameSuffix}`))
        return c;
    return undefined;
  }

  async packNames(item: string): Promise<string[]> {
    const own = await this.#item(item);
    return own ? [...(own.alias === null ? [] : [own.alias]), ...own.bundle] : [];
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

export async function picturesOf(labels: Labels, items: Iterable<string>, into: Map<string, string | undefined>,
  settled: () => void) {
  await Promise.all([...items].map(async (item) => {
    into.set(item, await labels.picture(item));
    settled();
  }));
}

export const noProbes = (): Probes => ({ names: new Map(), persons: new Map() });

async function nameOf(labels: Labels, item: string): Promise<string | undefined> {
  if (await labels.firstNamed([item]))
    return item;
  return labels.firstNamed(await labels.packNames(item));
}

export async function probe(labels: Labels, items: Iterable<string>, people: Iterable<string>, into: Probes,
  settled: () => void) {
  await Promise.all([...[...items].map(async (item) => {
    into.names.set(item, await nameOf(labels, item));
    settled();
  }), ...[...new Set(people)].map(async (actor) => {
    into.persons.set(actor, await labels.personOf(actor));
    settled();
  })]);
}
