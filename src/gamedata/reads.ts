import { read } from "longshot/content";
import { cached } from "../cached.ts";
import type { Raw } from "./placements.ts";

type Answer = { map: string; raws: readonly Raw[]; refusal?: unknown };

const noActors = () => new Set<string>();

function placementsOf(map: string): Promise<Answer> {
  try {
    return read.placements(map).then((raws) => ({ map, raws: raws ?? [] }), (refusal) => ({ map, raws: [], refusal }));
  } catch (refusal) {
    return Promise.resolve({ map, raws: [], refusal });
  }
}

export class PlacementReads {
  readonly #actors = new Map<string, Set<string>>();
  readonly #linkers = new Map<string, Set<string>>();
  #done = 0;

  wantActor(map: string, actor: string) {
    cached(this.#actors, map, noActors).add(actor);
  }

  wantLinks(map: string, actor: string) {
    this.wantActor(map, actor);
    cached(this.#linkers, map, noActors).add(actor);
  }

  #narrowed(map: string, raws: readonly Raw[]): Raw[] {
    const linkers = this.#linkers.get(map) ?? noActors(), actors = this.#actors.get(map) ?? noActors();
    const linked = new Set<string>();
    for (const p of raws)
      if (linkers.has(p.actor))
        p.links?.forEach((id) => linked.add(id));
    return raws.filter((p) => actors.has(p.actor) || linked.has(p.id));
  }

  get progress(): number {
    return this.#actors.size ? this.#done / this.#actors.size : 1;
  }

  async read(take: (answer: Answer) => void) {
    for (const map of this.#actors.keys()) {
      const answer = await placementsOf(map);
      this.#done++;
      take({ ...answer, raws: this.#narrowed(map, answer.raws) });
    }
  }
}
