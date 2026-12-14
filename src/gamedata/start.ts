import { read } from "longshot/content";
import { useData } from "../data.ts";
import { aloneInAFrame } from "../frames.ts";
import { debug, warn } from "../log.ts";
import { GameRead } from "./build.ts";
import { cachedCopy, store } from "./cache.ts";

let reading = false;

export const readingNow = () => reading;

async function readGame(reads: string) {
  const { data, complete } = await new GameRead().read();
  useData(data);
  reading = false;
  if (complete)
    await store(data, reads);
  else
    debug("the map data read lacks what the game did not give (said above): used, not kept");
}

export function startGameData() {
  const reads = read.version(), kept = cachedCopy(reads);
  if (kept) {
    useData(kept);
    return;
  }
  aloneInAFrame(() => {
    reading = true;
    readGame(reads).catch((e) => {
      reading = false;
      warn("reading the game's map data stopped after an error", e);
    });
  });
}
