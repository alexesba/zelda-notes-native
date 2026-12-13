import type { read } from "longshot/content";
import { cached } from "../cached.ts";
import { fileFloat } from "./numbers.ts";
import type { Spot } from "./table.ts";

export type Placed = { id: string; actor: string; at: Spot; params: Readonly<Record<string, unknown>>;
  links: readonly string[] };
export type Raw = NonNullable<Awaited<ReturnType<typeof read.placements>>>[number];
type Index = { ids: Map<string, Placed>; byActor: Map<string, Placed[]> };

export const readKey = (map: string, actor?: string) => (actor === undefined ? map : `${map}:${actor}`);

const NO_LINKS: readonly string[] = Object.freeze([]), NO_PARAMS = Object.freeze({});

function placed(p: Raw): Placed {
  const params = p.params && typeof p.params === "object" && !Array.isArray(p.params) &&
    Object.keys(p.params).length ? p.params as Record<string, unknown> : NO_PARAMS;
  return { id: p.id, actor: p.actor, at: p.position.map(fileFloat), links: p.links ?? NO_LINKS, params };
}

const nonePlaced = (): Placed[] => [];

function lastOfEach(found: readonly Placed[]): Placed[] {
  const byId = new Map<string, Placed>();
  for (const p of found)
    byId.set(p.id, p);
  return [...byId.values()];
}

export class Placements {
  readonly #read = new Map<string, Placed[]>();
  readonly #actors = new Map<string, Placed[]>();
  readonly #indexes = new Map<string, Index>();

  take(key: string, raws: readonly Raw[]) {
    const into = cached(this.#read, key, nonePlaced);
    for (const p of raws)
      into.push(placed(p));
  }

  #found(key: string): Placed[] {
    const found = this.#read.get(key);
    if (!found)
      throw new Error(`the placements ${key} were not read`);
    return found;
  }

  #index(map: string): Index {
    return cached(this.#indexes, map, () => {
      const index: Index = { ids: new Map(), byActor: new Map() };
      for (const p of this.#found(map)) {
        index.ids.set(p.id, p);
        cached(index.byActor, p.actor, nonePlaced).push(p);
      }
      return index;
    });
  }

  ofActor(map: string, actor: string): Placed[] {
    return cached(this.#actors, readKey(map, actor), (key) =>
      lastOfEach(this.#read.has(map) ? this.#index(map).byActor.get(actor) ?? [] : this.#found(key)));
  }

  inMap(map: string, id: string): Placed | undefined {
    return this.#index(map).ids.get(id);
  }
}
