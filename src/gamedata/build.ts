import { UnknownNameError } from "longshot";
import romfs from "longshot/romfs";
import { start as startWorker } from "longshot/worker";
import type { Data, Page, Rec } from "../data.ts";
import { warn, whenRefused } from "../log.ts";
import { Labels, noProbes, picturesOf, probe, type Probes } from "./labels.ts";
import { base64Pieces, intoPiece, piecesOf } from "./base64.ts";
import { Byml, BymlError } from "./byml.ts";
import { ChangeHash } from "./hash.ts";
import { asValue, FLAG_HASHES, type Found, type FromBuilder, type Labelled, type Stage, type ToBuilder }
  from "./messages.ts";
import { type Answer, type Linked, PlacementReads } from "./reads.ts";
import { wantReads, wantSquares } from "./records.ts";
import { inSteps, inStepsOf, nextFrame, turn, turnAlone, until } from "./steps.ts";
import { GAME, ROWS } from "./table.ts";

type Loading = { bytes: ArrayBuffer | null; error: unknown; settled: boolean };
type Inbound = Exclude<FromBuilder, { took: true } | { progress: unknown }>;
type Delivery =
  Extract<Inbound, { records: Rec[] } | { pages: [string, Page][] } | { table: string } | { pause: true }>;
type Delivered = { records: Rec[]; pages: [string, Page][]; table: Uint8Array };
type Built = { data: Data; probes: Probes };
type Gathered = { inputs: string; linked: Linked };
type Count = { done: number; all: number };
type GameFile = [name: string, bytes: Uint8Array];

const WORKER = "src/gamedata/build-worker.ts";
const INPUTS_WAITING = 4, PLACED_A_MESSAGE = 10, ROWS_A_STEP = 20, FLAGS_A_STEP = 200, HASHED_A_STEP = 8192;
const BOOL_FLAGS = ["Data", "Bool"], FLAG_HASH = "Hash", HASH_BYTES = Uint32Array.BYTES_PER_ELEMENT;
const STAGE_FRAMES: Record<Stage, number> = { rows: 20, reads: 300, files: 160, build: 5, layout: 17, labels: 160,
  delivery: 175 };
const STAGES = Object.keys(STAGE_FRAMES) as Stage[];
const ALL_FRAMES = STAGES.reduce((sum, s) => sum + STAGE_FRAMES[s], 0);
let stage: Stage = STAGES[0], stageShare = () => 0;

export function buildProgress(): number {
  const before = STAGES.slice(0, STAGES.indexOf(stage)).reduce((sum, s) => sum + STAGE_FRAMES[s], 0);
  return (before + STAGE_FRAMES[stage] * Math.min(1, stageShare())) / ALL_FRAMES;
}

function reached(at: Stage, share = () => 0) {
  stage = at;
  stageShare = share;
}

const shareOf = (count: Count) => () => (count.all ? count.done / count.all : 0);
const hashSteps = (bytes: number) => Math.ceil(bytes / HASHED_A_STEP);
const fileSteps = (bytes: number) => hashSteps(bytes) + piecesOf(bytes);

function load(path: string, options: { zstd?: boolean; dictionary?: string } = {}): Loading {
  const loading: Loading = { bytes: null, error: null, settled: false };
  const settle = (bytes: ArrayBuffer | null, error: unknown) => Object.assign(loading, { bytes, error, settled: true });
  try {
    romfs.load(path, options).then((bytes) => settle(bytes, null), (error) => settle(null, error));
  } catch (error) {
    settle(null, error);
  }
  return loading;
}

function noFlagHashes(): null {
  warn(`the game's flag list ${GAME.flagList} has no ${[...BOOL_FLAGS, FLAG_HASH].join("/")}`);
  return null;
}

async function flagHashes(bytes: ArrayBuffer | null, count: Count): Promise<Uint8Array | null> {
  if (!bytes)
    return null;
  const column = new Byml(bytes).column(BOOL_FLAGS, FLAG_HASH);
  if (!column)
    return noFlagHashes();
  count.all += Math.ceil(column.length / FLAGS_A_STEP) + fileSteps(column.length * HASH_BYTES);
  const hashes = new Uint32Array(column.length);
  let found = 0;
  await inStepsOf(column.length, (i) => {
    const hash = column.uint(i);
    if (hash !== undefined)
      hashes[found++] = hash;
    count.done += 1 / FLAGS_A_STEP;
  }, FLAGS_A_STEP);
  return found ? new Uint8Array(hashes.buffer, 0, found * HASH_BYTES) : noFlagHashes();
}

const asFound = (map: ReadonlyMap<string, string | undefined>, keys: readonly string[]): Found =>
  keys.map((k) => [k, map.get(k) ?? null]);

async function labelled(labels: Labels, asked: { items: string[]; people: string[]; pictures: boolean },
  probes: Probes): Promise<Labelled> {
  const pictures = new Map<string, string | undefined>();
  if (asked.pictures) {
    const all = 2 * asked.items.length + new Set(asked.people).size;
    reached("labels", () => (all ? (probes.names.size + probes.persons.size + pictures.size) / all : 1));
  }
  await Promise.all([probe(labels, asked.items, asked.people, probes),
    asked.pictures ? picturesOf(labels, asked.items, pictures) : null]);
  return { names: asFound(probes.names, asked.items), persons: asFound(probes.persons, asked.people),
    pictures: asFound(pictures, asked.pictures ? asked.items : []) };
}

export class GameRead {
  readonly #worker = startWorker(WORKER);
  readonly #inbox: Inbound[] = [];
  readonly #files: GameFile[] = [];
  readonly #filesCount: Count = { done: 0, all: 0 };
  readonly #inputs = new ChangeHash();
  #failed: Error | null = null;
  #complete = true;
  #waiting = 0;

  constructor() {
    this.#worker.message.on((m) => {
      const message = m as FromBuilder;
      if ("took" in message)
        this.#waiting--;
      else if ("progress" in message)
        reached(message.progress[0], () => message.progress[1]);
      else
        this.#inbox.push(message);
    });
    this.#worker.error.on((e) => {
      this.#failed = new Error(`the map data builder ${e.stopped ? "stopped" : "failed"}: ${e.message}`);
    });
  }

  #post(message: ToBuilder) {
    this.#unlessFailed();
    this.#worker.post(asValue(message));
  }

  #unlessFailed() {
    if (this.#failed)
      throw this.#failed;
  }

  async #input(make: () => ToBuilder, step = turn) {
    await until(() => this.#waiting < INPUTS_WAITING || this.#failed !== null);
    this.#unlessFailed();
    await step();
    this.#waiting++;
    this.#post(make());
  }

  async #next(): Promise<Inbound> {
    await until(() => this.#inbox.length > 0 || this.#failed !== null);
    this.#unlessFailed();
    return this.#inbox.shift() as Inbound;
  }

  #refused(what: string) {
    return whenRefused((e): null => {
      warn(`${what} can't be read`, e);
      this.#complete = false;
      return null;
    });
  }

  async #bytes(loading: Loading, what: string): Promise<ArrayBuffer | null> {
    await until(() => loading.settled);
    const bytes = loading.bytes;
    loading.bytes = null;
    if (loading.error instanceof UnknownNameError) {
      warn(`${what} is not in the game: read without it`);
      return null;
    }
    return loading.error ? this.#refused(what)(loading.error) : bytes;
  }

  async #placed({ key, raws, refusal }: Answer) {
    if (refusal !== undefined)
      this.#refused(`the placements ${key}`)(refusal);
    for (let i = 0; i === 0 || i < raws.length; i += PLACED_A_MESSAGE)
      await this.#input(() => ({ read: key, raws: raws.slice(i, i + PLACED_A_MESSAGE) }));
  }

  async #sent(name: string, bytes: Uint8Array, count: Count) {
    for (const [at, text] of base64Pieces(bytes)) {
      await this.#input(() => ({ file: name, size: bytes.length, at, bytes: text }), turnAlone);
      count.done++;
    }
  }

  async #flags(flagList: Loading, count: Count): Promise<Uint8Array | null> {
    const hashes = await flagHashes(await this.#bytes(flagList, GAME.flagList), count).catch((e: unknown) => {
      if (!(e instanceof BymlError))
        throw e;
      warn(`the game's flag list ${GAME.flagList} can't be read`, e);
      return null;
    });
    if (!hashes)
      this.#complete = false;
    return hashes;
  }

  async #hashed([name, bytes]: GameFile, count: Count) {
    this.#inputs.text(`${name}|${bytes.length}|`);
    await inStepsOf(hashSteps(bytes.length), (i) => {
      this.#inputs.bytes(bytes.subarray(i * HASHED_A_STEP, (i + 1) * HASHED_A_STEP));
      count.done++;
    });
  }

  async #read(loads: (readonly [string, Loading])[], flagList: Loading) {
    const count = this.#filesCount;
    reached("files", shareOf(count));
    for (const [path, loading] of loads) {
      const bytes = await this.#bytes(loading, path);
      if (bytes?.byteLength)
        this.#files.push([path, new Uint8Array(bytes)]);
    }
    count.all = this.#files.reduce((sum, [, bytes]) => sum + fileSteps(bytes.length), 0);
    const hashes = await this.#flags(flagList, count);
    if (hashes)
      this.#files.push([FLAG_HASHES, hashes]);
    for (const file of this.#files)
      await this.#hashed(file, count);
  }

  async gather(remembered?: Linked): Promise<Gathered> {
    const mapParam = (p: string) => load(p, { zstd: true, dictionary: GAME.mapParamDictionary });
    const loads = [...GAME.mapParams.map((p) => [p, mapParam(p)] as const),
      ...[GAME.captures, GAME.menus].map((p) => [p, load(p)] as const)];
    const flagList = load(GAME.flagList, { zstd: true, dictionary: GAME.flagListDictionary });
    const reads = new PlacementReads(remembered), rows: Count = { done: 0, all: ROWS.length };
    reached("rows", shareOf(rows));
    await inSteps(ROWS, (row) => {
      wantReads(row, reads);
      rows.done++;
    }, ROWS_A_STEP);
    wantSquares(reads);
    reached("reads", () => reads.progress);
    while (!reads.done) {
      reads.step();
      const answer = await reads.next();
      if (answer)
        await this.#placed(answer);
      else
        await nextFrame();
    }
    await this.#read(loads, flagList);
    this.#post({ hash: true });
    const hashed = await this.#next();
    if (!("hashed" in hashed))
      throw new Error(`the map data builder answered ${Object.keys(hashed).join(", ")} for its inputs' hash`);
    this.#inputs.text(hashed.hashed);
    return { inputs: this.#inputs.value, linked: reads.linked };
  }

  #collect(delivery: Delivery, data: Delivered): ToBuilder {
    if ("records" in delivery)
      data.records.push(...delivery.records);
    else if ("pages" in delivery)
      data.pages.push(...delivery.pages);
    else if ("table" in delivery)
      data.table = intoPiece(data.table, delivery.size, delivery.at, delivery.table);
    return { go: true };
  }

  async build(): Promise<Built> {
    for (const [name, bytes] of this.#files.splice(0))
      await this.#sent(name, bytes, this.#filesCount);
    reached("build");
    this.#post({ build: true });
    const labels = new Labels(), probes = noProbes();
    const data: Delivered = { records: [], pages: [], table: new Uint8Array() };
    let message = await this.#next();
    for (; !("done" in message); message = await this.#next()) {
      if ("failed" in message)
        throw new Error(`the map data builder failed: ${message.failed}`);
      if ("hashed" in message)
        throw new Error("the map data builder sent its inputs' hash again");
      this.#post("askLabels" in message ? { labels: await labelled(labels, message.askLabels, probes) }
        : this.#collect(message, data));
    }
    reached("delivery", () => 1);
    if (labels.refused)
      this.#complete = false;
    return { data: { records: data.records, pages: Object.fromEntries(data.pages), names: message.done,
      table: data.table }, probes };
  }

  get complete(): boolean {
    return this.#complete;
  }

  stop() {
    this.#worker.terminate();
  }
}
