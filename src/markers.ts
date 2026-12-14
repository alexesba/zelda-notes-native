import { ClaimError, LongshotError, type MapKind, type MapLayer } from "longshot";
import { mapLoaded } from "longshot/game";
import { checked, granted } from "longshot/items";
import { gameIcons, layer, override, type MapMarkerSpec } from "longshot/map";
import { save } from "longshot/storage";
import { hasData, LOOKS, PAGES, type Look, whenData } from "./data.ts";
import { RECHECK_FRAMES, THINGS_PER_FRAME } from "./limits.ts";
import { debug, warnOnce } from "./log.ts";
import { onPageChange, pageOn, SCREENS } from "./map-screens.ts";
import { masterOn, onMaster } from "./master.ts";
import { ALL, GAME, LEFT, NONE } from "./option-list.ts";
import { isOn, modeOf, onOpt } from "./options.ts";
import { onPins, pinnedIds } from "./pins.ts";
import { gameDrawsChests, gameTicksShown, shownOn } from "./shown.ts";
import { forgetPlacements, gameRule, placementChecked, readPlacements } from "./status.ts";
import { onFloor, thingsOn, type Thing } from "./things.ts";

type Show = "game" | "always" | "never";
type Kind = "chest" | "skull" | "heart" | "boss" | "tablet";
type Pass = { page: string; things: readonly Thing[]; at: number; icons: MapMarkerSpec[]; ticks: MapMarkerSpec[] };
type Sent = { icons: string; ticks: string };

const SCREEN_INDEX: Record<MapKind, 0 | 1> = { pause: 0, minimap: 1 };
const ICONS_ORDER = 1, TICKS_ORDER = 2;
const ICON_LAYERS: Record<MapKind, string> = { pause: "pause", minimap: "minimap" };
const TICK_LAYERS: Record<MapKind, string> = { pause: "pause-ticks", minimap: "minimap-ticks" };
const KINDS: readonly Kind[] = ["chest", "skull", "heart", "boss", "tablet"];
const ROW_SHOWS: Record<number, Show> = { [ALL]: "always", [NONE]: "never", [LEFT]: "never", [GAME]: "game" };

const layers = Object.fromEntries(SCREENS.map((on) => [on, {
  icons: layer(ICON_LAYERS[on], { order: ICONS_ORDER }), ticks: layer(TICK_LAYERS[on], { order: TICKS_ORDER }),
}])) as Record<MapKind, { icons: MapLayer; ticks: MapLayer }>;
const sent: Record<MapKind, Sent> = { pause: { icons: "[]", ticks: "[]" }, minimap: { icons: "[]", ticks: "[]" } };
const passes = new Map<MapKind, Pass>();
const due = new Set<MapKind>();
const overridden = new Map<string, Show>();
let totalsSent: boolean | null = null;
let overriding = true;
let pinned = pinnedIds();
let sinceCheck = 0;

const MARKER_ID = /^(\w+)\/(\d+)$/;

export function markerThing(layerName: string, id: string): { page: string; thing: Thing } | null {
  const mine = SCREENS.some((on) => layerName === ICON_LAYERS[on] || layerName === TICK_LAYERS[on]);
  const found = mine ? MARKER_ID.exec(id) : null;
  const thing = found ? thingsOn(found[1])[Number(found[2])] : undefined;
  return found && thing ? { page: found[1], thing } : null;
}

function redo() {
  for (const on of SCREENS)
    due.add(on);
}

function markerAt(t: Thing, n: number, page: string, on: MapKind, look: Look): MapMarkerSpec {
  return { id: `${page}/${n}`, at: { page, xz: t.xz }, ...onFloor(t.floor), icon: look.icon,
    ...(look.done ? { done: look.done } : {}), scale: look.scale[SCREEN_INDEX[on]],
    show: { pause: on === "pause", minimap: on === "minimap" } };
}

function place(on: MapKind, pass: Pass, t: Thing, n: number) {
  const [plain, done] = shownOn(on, t.rec, pass.page, pinned.has(t.rec.id));
  if (t.rec.kind === "place") {
    if (done)
      pass.icons.push(markerAt(t, n, pass.page, on, LOOKS.placeTick));
    return;
  }
  const look = LOOKS.kinds[t.rec.kind];
  if (!look || !(plain || done))
    return;
  pass.icons.push({ ...markerAt(t, n, pass.page, on, look), state: done ? "done" : "todo" });
  if (done && look.tick)
    pass.ticks.push(markerAt(t, n, pass.page, on, LOOKS.tick));
}

function begin(on: MapKind) {
  due.delete(on);
  const page = pageOn(on), things = page ? thingsOn(page) : [];
  readPlacements(things.flatMap((t) => (t.rec.placement ? [t.rec.placement] : [])));
  passes.set(on, { page, things, at: 0, icons: [], ticks: [] });
}

function setIfChanged(target: MapLayer, markers: MapMarkerSpec[], was: string): string {
  const now = JSON.stringify(markers);
  if (now !== was)
    target.set(markers);
  return now;
}

function send(on: MapKind, pass: Pass) {
  const was = sent[on];
  sent[on] = { icons: setIfChanged(layers[on].icons, pass.icons, was.icons),
    ticks: setIfChanged(layers[on].ticks, pass.ticks, was.ticks) };
}

function bossShows(): Map<string, Show> {
  const out = new Map<string, Show>();
  for (const page of new Set(SCREENS.map(pageOn)))
    for (const g of page ? gameIcons(page) : [])
      if (g.kind === "boss" && g.placement) {
        const flag = PAGES[page]?.boss;
        out.set(g.placement, flag && !gameRule(flag) ? "always" : "never");
      }
  return out;
}

function wantedShows(): Map<string, Show> {
  const out = new Map<string, Show>();
  if (!masterOn())
    return out;
  const rows: Record<Kind, Show> = {
    chest: gameDrawsChests() ? "game" : "never",
    skull: gameTicksShown("skull") ? "game" : "never",
    heart: gameTicksShown("heart") ? "game" : "never",
    boss: ROW_SHOWS[modeOf("bosses")],
    tablet: ROW_SHOWS[modeOf("tablets")],
  };
  for (const kind of KINDS)
    if (rows[kind] !== "game")
      out.set(kind, rows[kind]);
  if (modeOf("bosses") === LEFT)
    for (const [placement, show] of bossShows())
      out.set(placement, show);
  return out;
}

const isKind = (key: string): key is Kind => (KINDS as readonly string[]).includes(key);

function overrideAs(key: string, show: Show): boolean {
  try {
    override(isKind(key) ? key : { placement: key }, { show });
    return true;
  } catch (e) {
    if (!(e instanceof LongshotError))
      throw e;
    if (e instanceof ClaimError)
      overriding = false;
    warnOnce(`override:${e.name}`, `the game's own map icons can't be switched (${key})`, e);
    return false;
  }
}

function syncOverrides() {
  if (!overriding)
    return;
  const wanted = wantedShows();
  for (const [key, show] of wanted)
    if (overridden.get(key) !== show && overrideAs(key, show))
      overridden.set(key, show);
  for (const key of [...overridden.keys()])
    if (!wanted.has(key) && overrideAs(key, "game"))
      overridden.delete(key);
  const totals = masterOn() && isOn("totals");
  if (totals !== totalsSent && overriding && overrideCounters(totals))
    totalsSent = totals;
}

function overrideCounters(totals: boolean): boolean {
  try {
    override("counters", { totals });
    debug(`the counters' totals ${totals ? "shown" : "as the game's"}`);
    return true;
  } catch (e) {
    if (!(e instanceof LongshotError))
      throw e;
    warnOnce("counters", "the counters' totals can't be switched", e);
    return false;
  }
}

function step(on: MapKind, pass: Pass, most: number) {
  const end = Math.min(pass.things.length, pass.at + most);
  for (; pass.at < end; pass.at++)
    place(on, pass, pass.things[pass.at], pass.at);
}

export function updateMarkers() {
  if (!hasData())
    return;
  if (++sinceCheck >= RECHECK_FRAMES) {
    sinceCheck = 0;
    redo();
  }
  let budget = THINGS_PER_FRAME;
  for (const on of SCREENS) {
    if (!passes.has(on) && due.has(on))
      begin(on);
    const pass = passes.get(on);
    if (!pass || budget <= 0)
      continue;
    const before = pass.at;
    step(on, pass, budget);
    budget -= pass.at - before;
    if (pass.at < pass.things.length)
      continue;
    passes.delete(on);
    send(on, pass);
    syncOverrides();
  }
}

export function clearMarkers() {
  passes.clear();
  due.clear();
  for (const on of SCREENS) {
    layers[on].icons.clear();
    layers[on].ticks.clear();
  }
  for (const key of overridden.keys())
    overrideAs(key, "game");
  overridden.clear();
  if (totalsSent)
    overrideCounters(false);
}

onPageChange((on) => {
  passes.delete(on);
  due.add(on);
});
whenData(redo);
onOpt(null, redo);
onMaster(redo);
onPins(() => {
  pinned = pinnedIds();
  redo();
});
mapLoaded.on(redo);
save.loaded.on(() => {
  forgetPlacements();
  pinned = pinnedIds();
  redo();
});
checked.on((ev) => {
  placementChecked(ev.id, ev.resets);
  redo();
});
granted.on(redo);
