import type { read } from "longshot/content";
import { cached } from "../cached.ts";
import { fileFloat } from "./numbers.ts";
import type { Spot } from "./table.ts";

export type Placed = { id: string; actor: string; at: Spot; params: Readonly<Record<string, unknown>>;
  links: readonly string[] };
export type Raw = NonNullable<Awaited<ReturnType<typeof read.placements>>>[number];
type Index = { ids: Map<string, Placed>; byActor: Map<string, Placed[]> };

const NO_LINKS: readonly string[] = Object.freeze([]), NO_PARAMS = Object.freeze({});

function placed(p: Raw): Placed {
  const params = p.params && typeof p.params === "object" && !Array.isArray(p.params) &&
    Object.keys(p.params).length ? p.params as Record<string, unknown> : NO_PARAMS;
  return { id: p.id, actor: p.actor, at: p.position.map(fileFloat), links: p.links ?? NO_LINKS, params };
}

const nonePlaced = (): Placed[] => [];

export class Placements {
  readonly #read = new Map<string, readonly Placed[]>();
  readonly #indexes = new Map<string, Index>();

  take(map: string, raws: readonly Raw[]) {
    this.#read.set(map, raws.map(placed));
  }

  #index(map: string): Index {
    return cached(this.#indexes, map, () => {
      const found = this.#read.get(map);
      if (!found)
        throw new Error(`the placements of ${map} were not read`);
      const index: Index = { ids: new Map(), byActor: new Map() };
      for (const p of found)
        index.ids.set(p.id, p);
      for (const p of index.ids.values())
        cached(index.byActor, p.actor, nonePlaced).push(p);
      return index;
    });
  }

  ofActor(map: string, actor: string): readonly Placed[] {
    return this.#index(map).byActor.get(actor) ?? [];
  }

  inMap(map: string, id: string): Placed | undefined {
    return this.#index(map).ids.get(id);
  }
}
