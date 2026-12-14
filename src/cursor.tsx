import type { MapTarget } from "longshot";
import { pad } from "longshot/input";
import { chosen, cursor, focused } from "longshot/map";
import { Canvas, MapAnchor, mount } from "longshot/ui";
import { drawRays } from "./glow.ts";
import { isUp, onPageChange, onUpChange, pageOn } from "./map-screens.ts";
import { markerThing } from "./markers.ts";
import { masterOn } from "./master.ts";
import { followTexts, setPromptFace, showPanel } from "./panel.tsx";
import { isPinned, pinnedOn, togglePin } from "./pins.ts";
import { gameIconEntry, onFloor, spotOf, type Spot } from "./things.ts";

type Target = { entry: string; page: string; spot: Spot };

const RAYS_PX = 96;
const light = { size: { width: RAYS_PX, height: RAYS_PX } };
let on = false;
let hovered: Target | null = null;

function targetOf(t: MapTarget): Target | null {
  if (t.target === "marker" && t.layer !== null && t.id !== null) {
    const found = markerThing(t.layer, t.id);
    return found ? { entry: found.thing.entry, page: found.page, spot: found.thing } : null;
  }
  const g = t.target === "game" ? t.game : null;
  const entry = g ? gameIconEntry(g) : undefined;
  return g && entry ? { entry, page: g.at.page, spot: { xz: [g.at.xz[0], g.at.xz[1]], floor: g.floor ?? undefined } }
    : null;
}

function Light(props: { at: Target | null }) {
  const at = props.at;
  if (!at)
    return null;
  return (
    <MapAnchor at={{ page: at.page, xz: at.spot.xz }} {...onFloor(at.spot.floor)}>
      <Canvas style={light} onDraw={(d) => drawRays(d, RAYS_PX / 2, RAYS_PX / 2, RAYS_PX)} />
    </MapAnchor>
  );
}

const lit = mount(<Light at={null} />, { surface: "map", map: "pause" });

function hover(next: Target | null) {
  if (next?.entry === hovered?.entry && next?.page === hovered?.page)
    return;
  hovered = next;
  lit.update(<Light at={hovered} />);
}

function lastPinned(page: string): Target | null {
  const entry = pinnedOn(page).at(-1);
  const spot = entry === undefined ? null : spotOf(page, entry);
  return entry !== undefined && spot ? { entry, page, spot } : null;
}

export function updateCursor() {
  if (masterOn() !== on) {
    on = masterOn();
    if (on)
      cursor.enable();
    else
      stopCursor();
  }
  if (!on || !isUp("pause"))
    return;
  setPromptFace(pad.state().device === "keyboard" ? "mouse" : null);
  followTexts();
  const page = pageOn("pause"), shown = hovered ?? lastPinned(page);
  showPanel(shown?.entry ?? null, page, !!shown && isPinned(shown.entry, page));
}

export function stopCursor() {
  on = false;
  cursor.disable();
  hover(null);
  showPanel(null, "", false);
}

focused.on((t) => {
  if (on)
    hover(targetOf(t));
});
chosen.on((t) => {
  const target = on ? targetOf(t) : null;
  if (target)
    togglePin(target.entry, target.page);
});
onPageChange((kind) => {
  if (kind === "pause")
    hover(null);
});
onUpChange((kind) => {
  if (kind === "pause" && !isUp("pause"))
    hover(null);
});
