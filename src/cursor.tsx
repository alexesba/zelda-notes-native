import type { MapKind, MapTarget } from "longshot";
import { pad } from "longshot/input";
import { chosen, cursor, focused } from "longshot/map";
import { Box, Canvas, MapAnchor, mount } from "longshot/ui";
import { drawRays } from "./glow.ts";
import { isUp, onPageChange, onUpChange, pageOn } from "./map-screens.ts";
import { markerThing } from "./markers.ts";
import { masterOn } from "./master.ts";
import { followTexts, forgetPanels, setPromptFace, showPanel } from "./panel.tsx";
import { isPinned, pinnedOn, togglePin } from "./pins.ts";
import { gameIconEntry, onFloor, type Spot } from "./things.ts";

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
    <Box>
      <MapAnchor at={{ page: at.page, xz: at.spot.xz }} {...onFloor(at.spot.floor)}>
        <Canvas style={light} onDraw={(d) => drawRays(d, RAYS_PX / 2, RAYS_PX / 2, RAYS_PX)} />
      </MapAnchor>
    </Box>
  );
}

const lit = mount(<Light at={null} />, { surface: "map", map: "pause" });

const sameTarget = (a: Target | null, b: Target | null) => a === b || (!!a && !!b && a.entry === b.entry &&
  a.page === b.page && a.spot.xz[0] === b.spot.xz[0] && a.spot.xz[1] === b.spot.xz[1] && a.spot.floor === b.spot.floor);

function hover(next: Target | null) {
  if (sameTarget(next, hovered))
    return;
  hovered = next;
  lit.update(<Light at={hovered} />);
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
  const page = pageOn("pause"), entry = hovered?.entry ?? pinnedOn(page).at(-1) ?? null;
  showPanel(entry, page, entry !== null && isPinned(entry, page));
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
function leavePage(kind: MapKind) {
  if (kind !== "pause")
    return;
  hover(null);
  showPanel(null, "", false);
  forgetPanels();
}

onPageChange(leavePage);
onUpChange((kind) => {
  if (!isUp(kind))
    leavePage(kind);
});
