import type { MapKind } from "longshot";
import { state } from "longshot/game";
import { CATEGORIES, isCollectible, KINDS, onlyOtherAge, PAGES, type Collectible, type Rec } from "./data.ts";
import { masterOn } from "./master.ts";
import { ALL, GAME, LEFT, MINI_GAME, MINI_LEFT, MINI_PINNED, MINI_SAME, NONE, type OptionId } from "./option-list.ts";
import { choiceOf, isOn, modeOf } from "./options.ts";
import { canBeDone, gameFlag, isDone, prizeDone } from "./status.ts";

type Icons = [plain: number, done: number];
export type Seen = { page: string; held: boolean; hiddenHearts: ReadonlySet<string> };

const bit = (on: boolean): number => (on ? 1 : 0);
const shows = ([plain, done]: Icons) => plain === 1 || done === 1;

export function hiddenAsOtherAge(r: Rec): boolean {
  if (!isOn("this_age") || r.kind === "bean" || r.kind === "place" || !r.age)
    return false;
  return onlyOtherAge(r, state().age);
}

function shownByGame(place: Rec): boolean {
  return !place.flag || gameFlag(place.flag);
}

export const settingOf = (r: Rec): OptionId | undefined =>
  (r.kind === "place" ? (r.cat ? CATEGORIES[r.cat] : undefined) : KINDS[r.kind].setting);

function placeIcons(r: Rec): Icons {
  const setting = settingOf(r);
  const m = masterOn() && setting ? modeOf(setting) : GAME;
  const done = canBeDone(r) && isDone(r);
  const shown = m === ALL || (m === GAME && shownByGame(r)) || (m === LEFT && canBeDone(r) && !done);
  return [bit(shown), bit(shown && done && m !== GAME)];
}

function scrubIcons(r: Rec, m: number): Icons {
  const sellsOnce = (r.prizes ?? []).some((p) => p.flag);
  const unsold = (r.prizes ?? []).some((p) => p.flag && prizeDone(p) === false);
  return m === LEFT ? [bit(unsold), 0] : [bit(unsold || !sellsOnce), bit(sellsOnce && !unsold)];
}

function iconValues(r: Rec): Icons {
  return hiddenAsOtherAge(r) ? [0, 0] : iconsAtAnyAge(r);
}

function iconsAtAnyAge(r: Rec): Icons {
  if (r.kind === "place")
    return placeIcons(r);
  const setting = settingOf(r);
  const m = masterOn() && setting ? modeOf(setting) : NONE;
  if (m === NONE || m === GAME)
    return [0, 0];
  if (r.kind === "scrub")
    return scrubIcons(r, m);
  const done = isDone(r);
  if (m === LEFT)
    return [bit(canBeDone(r) && !done), 0];
  return [bit(!done), bit(done)];
}

export function minimapMode(): number {
  return masterOn() ? choiceOf("minimap") : MINI_GAME;
}

function onMinimap(r: Rec, [plain, done]: Icons, pinned: boolean): Icons {
  switch (minimapMode()) {
    case MINI_SAME:
      return [plain, done];
    case MINI_GAME:
      return [bit(r.kind === "place" && shownByGame(r)), 0];
    case MINI_LEFT:
      return [bit(!!plain && !(r.kind === "place" && isDone(r))), 0];
    case MINI_PINNED:
      return pinned ? [plain, done] : [0, 0];
    default:
      return [0, 0];
  }
}

export function gameTicksShown(kind: Collectible): boolean {
  const setting = KINDS[kind].setting;
  const m = setting ? modeOf(setting) : ALL;
  return !masterOn() || m === ALL || m === GAME;
}

function gameChests(): boolean {
  return !masterOn() || choiceOf("chests") === GAME;
}

function gameChestIcons(rec: Rec, held: boolean): Icons {
  if (!held)
    return [0, 0];
  return isDone(rec) ? [0, 1] : [1, 0];
}

const badgeOn = (page: string, id: string) => !!PAGES[page]?.badges?.some(([heart]) => heart === id);

export function mapAndCompassHeld(page: string): boolean {
  const pg = PAGES[page];
  return !!pg?.compass && !!pg.dungeonMap && gameFlag(pg.compass) && gameFlag(pg.dungeonMap);
}

export function gameDrawsChests(): boolean {
  const m = minimapMode();
  return gameChests() && (m === MINI_SAME || m === MINI_GAME);
}

function chestShown(on: MapKind, r: Rec, seen: Seen, pinned: boolean): Icons {
  if (gameDrawsChests())
    return [0, 0];
  const asGame = (): Icons => (r.tb ? gameChestIcons(r, seen.held) : [0, 0]);
  const map = gameChests() ? asGame() : iconValues(r);
  if (on === "pause")
    return map;
  return minimapMode() === MINI_GAME ? asGame() : onMinimap(r, map, pinned);
}

function collectibleShown(on: MapKind, r: Rec & { kind: Collectible }, seen: Seen, pinned: boolean): Icons {
  const map = iconValues(r);
  if (on === "pause")
    return [map[0], 0];
  const m = minimapMode();
  const ticked = (m === MINI_SAME || (m === MINI_PINNED && pinned)) && gameTicksShown(r.kind) &&
    !badgeOn(seen.page, r.id) && !seen.hiddenHearts.has(r.id) && isDone(r);
  return [onMinimap(r, map, pinned)[0], bit(ticked)];
}

export function shownOn(on: MapKind, r: Rec, seen: Seen, pinned: boolean): Icons {
  if (r.kind === "chest")
    return chestShown(on, r, seen, pinned);
  if (isCollectible(r.kind))
    return collectibleShown(on, r as Rec & { kind: Collectible }, seen, pinned);
  const map = iconValues(r);
  const shown = on === "pause" ? map : onMinimap(r, map, pinned);
  return r.kind === "place" ? [0, bit(!!shown[1] && shownByGame(r))] : shown;
}

export function onMap(rec: Rec | undefined, page: string): boolean {
  if (!masterOn())
    return false;
  if (!rec)
    return true;
  if (isCollectible(rec.kind) && isDone(rec) && gameTicksShown(rec.kind))
    return true;
  if (badgeOn(page, rec.id) && isDone(rec))
    return true;
  if (rec.kind === "chest" && rec.tb && gameChests())
    return shows(gameChestIcons(rec, mapAndCompassHeld(page)));
  return shows(iconsAtAnyAge(rec));
}
