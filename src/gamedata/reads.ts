import { read } from "longshot/content";
import { cached } from "../cached.ts";
import { type Raw, readKey } from "./placements.ts";

type Wanted = { key: string; map: string; actor?: string };
type Answer = { key: string; raws: readonly Raw[]; refusal?: unknown };

const READS_AT_ONCE = 4;

const noActors = () => new Set<string>();
const byId = (a: Raw, b: Raw) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

function placementsOf(w: Wanted): Promise<Answer> {
  try {
    return read.placements(w.map, w.actor === undefined ? {} : { actor: w.actor })
      .then((raws) => ({ key: w.key, raws: raws ?? [] }), (refusal) => ({ key: w.key, raws: [], refusal }));
  } catch (refusal) {
    return Promise.resolve({ key: w.key, raws: [], refusal });
  }
}

export class PlacementReads {
  readonly #wanted = new Map<string, Wanted>();
  readonly #actors = new Map<string, Set<string>>();
  readonly #linkers = new Map<string, Set<string>>();
  #done = 0;

  #want(w: Wanted) {
    if (!this.#wanted.has(w.key))
      this.#wanted.set(w.key, w);
  }

  wantActor(map: string, actor: string) {
    cached(this.#actors, map, noActors).add(actor);
    this.#want({ key: readKey(map, actor), map, actor });
  }

  wantLinks(map: string, actor: string) {
    this.wantActor(map, actor);
    cached(this.#linkers, map, noActors).add(actor);
    this.#want({ key: readKey(map), map });
  }

  #narrowed(map: string, raws: readonly Raw[]): Raw[] {
    const linkers = this.#linkers.get(map) ?? noActors(), actors = this.#actors.get(map) ?? noActors();
    const linked = new Set<string>();
    for (const p of raws)
      if (linkers.has(p.actor))
        p.links?.forEach((id) => linked.add(id));
    return raws.filter((p) => actors.has(p.actor) || linked.has(p.id)).sort(byId);
  }

  get progress(): number {
    return this.#wanted.size ? this.#done / this.#wanted.size : 1;
  }

  async read(take: (answer: Answer) => void) {
    const whole = new Set([...this.#wanted.values()].flatMap((w) => (w.actor === undefined ? [w.map] : [])));
    const queue = [...this.#wanted.values()].filter((w) => w.actor === undefined || !whole.has(w.map));
    const running = new Map<string, Promise<Answer>>();
    const wholeRunning = () => [...running.keys()].some((key) => this.#wanted.get(key)?.actor === undefined);
    const next = () => queue.findIndex((w) => w.actor !== undefined || !wholeRunning());
    while (queue.length || running.size) {
      for (let i = next(); i >= 0 && running.size < READS_AT_ONCE; i = next()) {
        const [w] = queue.splice(i, 1);
        running.set(w.key, placementsOf(w));
      }
      const answer = await Promise.race(running.values());
      running.delete(answer.key);
      const map = this.#wanted.get(answer.key)?.map ?? "";
      take(whole.has(map) ? { ...answer, raws: this.#narrowed(map, answer.raws) } : answer);
      this.#done += whole.has(map) ? 1 + (this.#actors.get(map)?.size ?? 0) : 1;
    }
  }
}
