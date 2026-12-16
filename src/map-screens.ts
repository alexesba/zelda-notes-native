import type { MapKind, MapScreen } from "longshot";
import { changed, screen } from "longshot/map";
import { signal } from "./signal.ts";

type Shown = { page: string; up: boolean; open: boolean };

export const SCREENS: readonly MapKind[] = ["pause", "minimap"];
export const perScreen = <T>(make: (on: MapKind) => T) =>
  Object.fromEntries(SCREENS.map((on) => [on, make(on)])) as Record<MapKind, T>;
const shown: Record<MapKind, Shown> = perScreen(() => ({ page: "", up: false, open: false }));
let cameUpLast: MapKind = "minimap";
const pageChanged = signal<MapKind>();
const upChanged = signal<MapKind>();

function take(kind: MapKind, s: MapScreen | null) {
  const page = s?.page ?? "", open = !!s?.open, up = open && s?.view === "area";
  const was = shown[kind];
  shown[kind] = { page, up, open };
  if (up && !was.up)
    cameUpLast = kind;
  else if (!up && cameUpLast === kind)
    cameUpLast = SCREENS.find(isUp) ?? kind;
  if (page !== was.page)
    pageChanged.emit(kind);
  if (up !== was.up)
    upChanged.emit(kind);
}

export const pageOn = (kind: MapKind) => shown[kind].page;
export const isUp = (kind: MapKind) => shown[kind].up;
export const isOpen = (kind: MapKind) => shown[kind].open;
export const shownScreen = () => cameUpLast;

export function onPageChange(listener: (kind: MapKind) => void) {
  pageChanged.on(listener);
}

export function onUpChange(listener: (kind: MapKind) => void) {
  upChanged.on(listener);
}

for (const kind of SCREENS)
  take(kind, screen({ kind }));
changed.on((c) => take(c.kind, c));
