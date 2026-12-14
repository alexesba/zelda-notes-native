import type { Frame, MapKind } from "longshot";
import { Box, Canvas, createCanvas, MapAnchor, mount, type Mounted } from "longshot/ui";
import { NAVI } from "./data.ts";
import { drawNavi, GLOW_SWELL, NAVI_AT, NAVI_BOB_PX, type NaviLook, stepDue } from "./glow.ts";
import { MAX_PINS } from "./limits.ts";
import { isUp, pageOn, SCREENS } from "./map-screens.ts";
import { masterOn } from "./master.ts";
import { MARKS_MAP, MARKS_MINI, MINI_OFF } from "./option-list.ts";
import { pinMarksOn } from "./options.ts";
import { currentPins } from "./pins.ts";
import { minimapMode } from "./shown.ts";
import { onFloor, spotOf, type Spot } from "./things.ts";

type Shown = { page: string; spots: Spot[] };

const LOOK: Record<MapKind, NaviLook> = { pause: "map", minimap: "mini" };
const MARKS: Record<MapKind, number> = { pause: MARKS_MAP, minimap: MARKS_MINI };

function sideOf(look: NaviLook): number {
  const l = NAVI.looks[look], grown = 1 + GLOW_SWELL;
  const body = l.k * (Math.max(Math.abs(NAVI_AT.x), Math.abs(NAVI_AT.y)) + NAVI_BOB_PX) + l.glow.side * grown / 2;
  return 2 * Math.ceil(Math.max(l.tint.side * grown / 2, body));
}

const SIDES: Record<MapKind, number> = { pause: sideOf(LOOK.pause), minimap: sideOf(LOOK.minimap) };
const canvases = Object.fromEntries(SCREENS.map((kind) => [kind,
  Array.from({ length: MAX_PINS }, () => createCanvas())])) as Record<MapKind, ReturnType<typeof createCanvas>[]>;

function NaviPins(props: { kind: MapKind; shown: Shown }) {
  const side = SIDES[props.kind];
  return (
    <Box>
      {props.shown.spots.map((s, k) => (
        <MapAnchor key={`${k}`} at={{ page: props.shown.page, xz: s.xz }} {...onFloor(s.floor)}>
          <Canvas canvas={canvases[props.kind][k]} style={{ size: { width: side, height: side } }} />
        </MapAnchor>
      ))}
    </Box>
  );
}

const nothing: Shown = { page: "", spots: [] };
const roots = Object.fromEntries(SCREENS.map((kind) => [kind,
  mount(<NaviPins kind={kind} shown={nothing} />, { surface: "map", map: kind })])) as Record<MapKind, Mounted>;
const drawnKeys: Record<MapKind, string> = { pause: "", minimap: "" };
const drawnAt: Record<MapKind, number> = { pause: -1, minimap: -1 };
let clock = 0;

function wanted(kind: MapKind): Shown {
  const page = pageOn(kind);
  if (!masterOn() || !isUp(kind) || !pinMarksOn(MARKS[kind]) || (kind === "minimap" && minimapMode() === MINI_OFF))
    return nothing;
  const spots = currentPins().filter((p) => p.page === page).flatMap((p) => spotOf(page, p.entry) ?? []);
  return { page, spots };
}

function show(kind: MapKind, shown: Shown) {
  const key = JSON.stringify(shown);
  if (key === drawnKeys[kind])
    return;
  drawnKeys[kind] = key;
  drawnAt[kind] = -1;
  roots[kind].update(<NaviPins kind={kind} shown={shown} />);
}

export function updateMapNavi({ dt }: Frame) {
  clock += dt;
  for (const kind of SCREENS) {
    const shown = wanted(kind);
    show(kind, shown);
    if (!shown.spots.length || !stepDue(clock, drawnAt[kind]))
      continue;
    drawnAt[kind] = clock;
    const side = SIDES[kind];
    shown.spots.forEach((_, k) => canvases[kind][k].redraw((d) => drawNavi(d, side / 2, side / 2, clock, LOOK[kind])));
  }
}

export function hideMapNavi() {
  for (const kind of SCREENS)
    show(kind, nothing);
}
