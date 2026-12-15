import { UnknownNameError } from "longshot";
import { flags, state } from "longshot/game";
import romfs from "longshot/romfs";
import { start as startWorker } from "longshot/worker";
import type { Page, Rec } from "../data.ts";
import { warn, whenRefused } from "../log.ts";
import { inPlay } from "../status.ts";
import { base64Pieces } from "./base64.ts";
import { asValue, type Built, type FromBuilder, type Stage, type ToBuilder } from "./messages.ts";
import { inStepsOf, turnAlone, until } from "./steps.ts";
import { GAME } from "./table.ts";

type Inbound = Exclude<FromBuilder, { took: true } | { progress: unknown }>;
type GameFile = { path: string; zstd: boolean };

const WORKER = "src/gamedata/build-worker.ts";
const PIECES_WAITING = 4, FLAGS_A_STEP = 64, FLAGS_MADE = "PlayerStatus.Life";
const STAGE_FRAMES: Record<Stage, number> = { reads: 300, build: 5, layout: 17, labels: 160, delivery: 60 };
const SENDING_FRAMES = 57, PERCENT = 100;
const STAGES = Object.keys(STAGE_FRAMES) as Stage[];
const ALL_FRAMES = STAGES.reduce((sum, s) => sum + STAGE_FRAMES[s], SENDING_FRAMES);
const FILES: readonly GameFile[] = [{ path: GAME.mapParam, zstd: true }, { path: GAME.captures, zstd: false },
  { path: GAME.menus, zstd: false }];
let stage: Stage = STAGES[0], stageShare = 0, sentShare = 0;

function resetProgress() {
  stage = STAGES[0];
  stageShare = 0;
  sentShare = 0;
}

export function buildPercent(): number {
  const before = STAGES.slice(0, STAGES.indexOf(stage)).reduce((sum, s) => sum + STAGE_FRAMES[s], 0);
  const sending = SENDING_FRAMES * (stage === STAGES[0] ? sentShare : 1);
  return Math.floor((before + sending + STAGE_FRAMES[stage] * Math.min(1, stageShare)) / ALL_FRAMES * PERCENT);
}

function reached(at: Stage, share: number) {
  stage = at;
  stageShare = share;
}

async function existing(names: readonly string[]): Promise<boolean[]> {
  await until(() => flags.exists(FLAGS_MADE) || inPlay(state().mode));
  const found: boolean[] = [];
  await inStepsOf(names.length, (i) => found.push(flags.exists(names[i])), FLAGS_A_STEP);
  return found;
}

export class GameRead {
  readonly #worker = startWorker(WORKER);
  readonly #inbox: Inbound[] = [];
  #failed: Error | null = null;
  #waiting = 0;
  #complete = true;

  constructor() {
    resetProgress();
    this.#worker.message.on((m) => {
      const message = m as FromBuilder;
      if ("took" in message)
        this.#waiting--;
      else if ("progress" in message)
        reached(...message.progress);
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

  async #next(): Promise<Inbound> {
    await until(() => this.#inbox.length > 0 || this.#failed !== null);
    this.#unlessFailed();
    return this.#inbox.shift() as Inbound;
  }

  async #bytes({ path, zstd }: GameFile): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await romfs.load(path, zstd ? { zstd: true, dictionary: GAME.dictionary } : {}));
    } catch (e) {
      return whenRefused((refusal): null => {
        warn(refusal instanceof UnknownNameError ? `${path} is not in the game: read without it`
          : `${path} can't be read`, refusal);
        this.#complete = false;
        return null;
      })(e);
    }
  }

  async #send(files: readonly GameFile[]) {
    const loaded = await Promise.all(files.map((f) => this.#bytes(f)));
    const all = loaded.reduce((sum, bytes) => sum + (bytes?.length ?? 0), 0);
    const shareOf = (sent: number) => (all ? sent / all : 1);
    let done = 0;
    for (const [i, { path }] of files.entries()) {
      const bytes = loaded[i] ?? new Uint8Array();
      for (const [at, text] of base64Pieces(bytes)) {
        await until(() => this.#waiting < PIECES_WAITING || this.#failed !== null);
        await turnAlone();
        this.#waiting++;
        this.#post({ file: path, size: bytes.length, at, bytes: text });
        sentShare = shareOf(done + at);
      }
      done += bytes.length;
      sentShare = shareOf(done);
    }
    this.#post({ filesSent: true });
  }

  async read(): Promise<Built> {
    try {
      return await this.#delivered();
    } finally {
      this.#failed ??= new Error("the map data read has ended");
      this.#worker.terminate();
    }
  }

  async #delivered(): Promise<Built> {
    this.#post({ build: true });
    const sending = this.#send(FILES);
    sending.catch(() => {});
    const records: Rec[] = [], pages: [string, Page][] = [];
    for (let message = await this.#next(); ; message = await this.#next()) {
      if ("failed" in message)
        throw new Error(`the map data builder failed: ${message.failed}`);
      if ("done" in message) {
        await sending;
        reached("delivery", 1);
        return { data: { records, pages: Object.fromEntries(pages), names: message.done },
          complete: this.#complete && message.complete };
      }
      if ("askFlags" in message)
        this.#post({ flags: await existing(message.askFlags) });
      else {
        if ("records" in message)
          records.push(...message.records);
        else if ("pages" in message)
          pages.push(...message.pages);
        this.#post({ go: true });
      }
    }
  }
}
