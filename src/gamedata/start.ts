import { useData } from "../data.ts";
import { debug, warn } from "../log.ts";
import { GameRead } from "./build.ts";
import { cachedCopy, type Key, store } from "./cache.ts";
import { inGame, Labels, noProbes, probe, probedOf, probesDigest } from "./labels.ts";
import { turnAlone } from "./steps.ts";
import { GAME } from "./table.ts";

let reading = true, justRead = false;

export const readingNow = () => reading;
export const usingDataJustRead = () => justRead;

const mapFilesThere = () => inGame(GAME.mapParams[0]);

async function asStored(key: Key, inputs: string): Promise<boolean> {
  const { items, people, packNames = {} } = key.probed;
  return inputs === key.inputs &&
    await probesDigest(await probe(new Labels(), items, people, noProbes(), packNames), key.probed) === key.labels;
}

async function readGame(kept: Key | null) {
  if (kept && !mapFilesThere()) {
    debug("the game's map files can't be found: the stored map data is kept as it is");
    return;
  }
  let run = new GameRead();
  try {
    let gathered = await run.gather(kept?.linked);
    if (kept?.linked && gathered.inputs !== kept.inputs) {
      debug("the map data read with the shops' kept actors differs from the stored copy: read again, the shop maps " +
        "are read whole");
      run.stop();
      run = new GameRead();
      gathered = await run.gather();
    }
    if (kept && await asStored(kept, gathered.inputs)) {
      debug("the game's map data is as stored");
      return;
    }
    const built = await run.build();
    if (!kept) {
      await turnAlone();
      useData(built.data);
      justRead = true;
    }
    reading = false;
    if (!run.complete) {
      debug(`the map data read lacks what the game did not give (said above): ${kept ? "dropped" : "used, not kept"}`);
      return;
    }
    if (kept)
      debug("the game's map data changed since it was stored (another mod's map or texts?): read again, used from " +
        "the next start");
    const probed = probedOf(built.probes);
    await store(built.data, { inputs: gathered.inputs, linked: gathered.linked,
      labels: await probesDigest(built.probes, probed), probed });
  } finally {
    run.stop();
  }
}

export function startGameData() {
  const kept = cachedCopy();
  if (kept) {
    useData(kept.data);
    reading = false;
  }
  readGame(kept?.key ?? null).catch((e) => {
    reading = false;
    warn("reading the game's map data stopped after an error", e);
  });
}
