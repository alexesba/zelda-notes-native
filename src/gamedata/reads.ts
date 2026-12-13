import { read } from "longshot/content";
import { cached } from "../cached.ts";
import { type Raw, readKey } from "./placements.ts";
import { turn } from "./steps.ts";

type Wanted = { key: string; map: string; actor?: string };
type Queue = { whole: Wanted[]; actors: Wanted[]; reads: number };
type Settled = Answer & { map: string };
type Gathering = { linkers: Set<string>; actors: Set<string>; left: number; parts: (readonly Raw[])[];
  refusal?: unknown };
export type Answer = { key: string; raws: readonly Raw[]; refusal?: unknown };
export type Linked = Readonly<Record<string, readonly string[]>>;

export const READS_AT_ONCE = 4;
const WHOLE_AT_ONCE = 1, NARROWED_A_STEP = 2000;

const noActors = () => new Set<string>();
const byId = (a: Raw, b: Raw) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export class PlacementReads {
  readonly #wanted = new Map<string, Wanted>();
  readonly #actors = new Map<string, Set<string>>();
  readonly #linkers = new Map<string, Set<string>>();
  readonly #linkedActors = new Map<string, Set<string>>();
  readonly #gathering = new Map<string, Gathering>();
  readonly #settled: Settled[] = [];
  readonly #remembered: Linked;
  #queue: Queue | null = null;
  #inFlight = 0;
  #wholeOut = 0;
  #taken = 0;
  #narrowing = 0;

  constructor(remembered: Linked = {}) {
    this.#remembered = remembered;
  }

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
    const remembered = this.#remembered[map];
    if (remembered)
      remembered.forEach((linked) => this.#want({ key: readKey(map, linked), map, actor: linked }));
    else
      this.#want({ key: readKey(map), map });
  }

  #queued(): Queue {
    if (!this.#queue) {
      const all = [...this.#wanted.values()], whole = all.filter((w) => w.actor === undefined);
      const wholeMaps = new Set(whole.map((w) => w.map));
      const actors = all.filter((w) => w.actor !== undefined && !wholeMaps.has(w.map));
      for (const [map, linkers] of this.#linkers)
        this.#gathering.set(map, { linkers, actors: cached(this.#actors, map, noActors), left: 0, parts: [] });
      for (const w of [...whole, ...actors]) {
        const gathering = this.#gathering.get(w.map);
        if (gathering)
          gathering.left++;
      }
      this.#queue = { whole, actors, reads: whole.length + actors.length };
    }
    return this.#queue;
  }

  #nextRead(queue: Queue): Wanted | undefined {
    if (this.#inFlight >= READS_AT_ONCE)
      return undefined;
    return this.#wholeOut < WHOLE_AT_ONCE && queue.whole.length ? queue.whole.shift() : queue.actors.shift();
  }

  step() {
    const queue = this.#queued();
    for (let w = this.#nextRead(queue); w; w = this.#nextRead(queue)) {
      const { key, map, actor } = w;
      this.#inFlight++;
      if (actor === undefined)
        this.#wholeOut++;
      const settle = (raws: readonly Raw[], refusal?: unknown) => {
        this.#inFlight--;
        this.#settled.push({ key, map, raws, refusal });
      };
      try {
        read.placements(map, actor === undefined ? {} : { actor }).then((raws) => settle(raws ?? []),
          (refusal) => settle([], refusal));
      } catch (refusal) {
        settle([], refusal);
      }
    }
  }

  async next(): Promise<Answer | undefined> {
    for (let s = this.#settled.shift(); s; s = this.#settled.shift()) {
      const gathering = this.#gathering.get(s.map);
      if (!gathering) {
        this.#taken++;
        return { key: s.key, raws: s.raws, refusal: s.refusal };
      }
      gathering.parts.push(s.raws);
      gathering.refusal ??= s.refusal;
      if (--gathering.left) {
        this.#taken++;
        continue;
      }
      try {
        const raws = await this.#narrowed(s.map, gathering);
        return { key: readKey(s.map), raws, refusal: gathering.refusal };
      } finally {
        if (s.key === readKey(s.map))
          this.#wholeOut--;
        this.#taken++;
        this.#narrowing = 0;
        this.#gathering.delete(s.map);
      }
    }
    return undefined;
  }

  async #narrowed(map: string, { linkers, actors, parts }: Gathering): Promise<Raw[]> {
    const found = cached(this.#linkedActors, map, noActors), linked = new Set<string>(), kept: Raw[] = [];
    const passes = [(p: Raw) => {
      if (linkers.has(p.actor))
        p.links?.forEach((id) => linked.add(id));
    }, (p: Raw) => {
      if (actors.has(p.actor))
        kept.push(p);
      else if (linked.has(p.id)) {
        kept.push(p);
        found.add(p.actor);
      }
    }];
    const all = passes.length * parts.reduce((sum, raws) => sum + raws.length, 0), stepped = all > NARROWED_A_STEP;
    let seen = 0;
    for (const pass of passes)
      for (const raws of parts)
        for (const p of raws) {
          if (stepped && seen % NARROWED_A_STEP === 0) {
            this.#narrowing = seen / all;
            await turn();
          }
          seen++;
          pass(p);
        }
    return kept.sort(byId);
  }

  get linked(): Linked {
    return Object.fromEntries([...this.#linkedActors].map(([map, actors]) => [map, [...actors].sort()]));
  }

  get done(): boolean {
    return this.#queue !== null && this.#taken === this.#queue.reads;
  }

  get progress(): number {
    return this.#queue?.reads ? (this.#taken + this.#narrowing) / this.#queue.reads : 0;
  }
}
