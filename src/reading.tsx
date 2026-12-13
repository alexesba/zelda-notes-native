import { state } from "longshot/game";
import { t } from "longshot/i18n";
import { save } from "longshot/storage";
import { Canvas, createCanvas, mount, type Mounted } from "longshot/ui";
import { measure, write } from "./font.ts";
import { buildProgress } from "./gamedata/build.ts";
import { readingNow, usingDataJustRead } from "./gamedata/start.ts";
import { inPlay } from "./status.ts";
import { textOrEmpty } from "./texts.ts";
import { TINT } from "./theme.ts";

const PX = 26, H = 40, PAD = 6, BASELINE = 28, MARGIN = 40, PERCENT = 100;
const READY = "ready";
const canvas = createCanvas();
let shown: number | typeof READY | null = null;
let readyDismissed = false;
let line: Mounted | null = null;

function lineNow(): number | typeof READY | null {
  if (readingNow())
    return Math.floor(buildProgress() * PERCENT);
  readyDismissed ||= usingDataJustRead() && inPlay(state().mode);
  return usingDataJustRead() && !readyDismissed ? READY : null;
}

export function hideReading() {
  line?.unmount();
  line = null;
}

export function showReading() {
  const now = lineNow();
  if (now === null) {
    hideReading();
    return;
  }
  if (now === shown && line)
    return;
  shown = now;
  const text = now === READY ? textOrEmpty("map.ready") : textOrEmpty("map.reading", { done: `${now}` });
  const w = Math.ceil(measure(text, PX)) + 2 * PAD;
  const drawn = <Canvas canvas={canvas} style={{ size: { width: w, height: H } }} />;
  if (line)
    line.update(drawn);
  else
    line = mount(drawn, { surface: "hud", id: "reading", title: t("hud.reading"), region: "bottom-left",
      margin: MARGIN, hideWithGame: false });
  canvas.redraw((d) => write(d, text, PAD, BASELINE, PX, TINT.title));
}

save.loaded.on(() => {
  readyDismissed = usingDataJustRead();
});
