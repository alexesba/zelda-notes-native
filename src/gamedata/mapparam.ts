import type { Byml, BymlValue } from "./byml.ts";
import type { Spot } from "./table.ts";

export type Entry = { [key: string]: BymlValue };
export type Holder = { at: Entry; floor: number | null };

const ID_DIGITS = 16;
const FLOORS = "Floor", FLOOR_Y = "TransY", MIN_FLOOR = "MinFloor", ROOMS = "Room", TRANS = "Trans";
const BOSS_ROOM_ID = "BossRoomId", ENTRANCES = "Entrance";
const NAME = "GameDataHashName", INSTANCE_ID = "InstanceID", ACTOR_HASH = "ActorHash", TYPE = "Type";
const SIGNS = "CollectSign", HEARTS = "CollectHeart";
const X = 0, Y = 1, Z = 2;

export const isEntry = (v: BymlValue | undefined): v is Entry => !!v && typeof v === "object" && !Array.isArray(v);

export function mapParamPages(file: Byml | null): Map<string, Entry> {
  const pages = new Map<string, Entry>(), root = file?.value();
  if (root === undefined)
    return pages;
  if (!isEntry(root))
    throw new Error("the game's MapParam is not a dictionary of pages");
  for (const [key, page] of Object.entries(root)) {
    if (!isEntry(page))
      throw new Error(`the game's MapParam page ${key} is not a dictionary`);
    pages.set(key, page);
  }
  return pages;
}

export function listOf(file: Byml | null, name: string): Entry[] {
  const root = file?.value();
  return isEntry(root) ? entries(root, name) : [];
}

export function entries(at: Entry, list: string): Entry[] {
  const v = at[list];
  return Array.isArray(v) ? v.filter(isEntry) : [];
}

export const isDungeon = (page: Entry) => FLOORS in page;
export const floorsOf = (page: Entry) => entries(page, FLOORS);
export const floorHeights = (page: Entry) => floorsOf(page).map((f) => numberOf(f, FLOOR_Y));
export const minFloor = (page: Entry) => numberOf(page, MIN_FLOOR);
export const collectSigns = (at: Entry) => entries(at, SIGNS);
export const collectHearts = (at: Entry) => entries(at, HEARTS);

export function bossRoomEntrances(page: Entry): Spot[] {
  const rooms = entries(page, ROOMS), room = numberOf(page, BOSS_ROOM_ID, -1);
  return room >= 0 && room < rooms.length ? entries(rooms[room], ENTRANCES).map(spotOf) : [];
}

export function holders(page: Entry): Holder[] {
  return [{ at: page, floor: null }, ...floorsOf(page).map((at, i) => ({ at, floor: i }))];
}

const idValue = (v: BymlValue | undefined): bigint =>
  (typeof v === "bigint" ? v : typeof v === "number" && Number.isInteger(v) ? BigInt(v) : 0n);
const hexId = (n: bigint) => (n > 0n ? BigInt.asUintN(64, n).toString(16).padStart(ID_DIGITS, "0") : "");

export const idOf = (v: BymlValue | undefined): string => hexId(idValue(v));
export const instanceIdOf = (e: Entry) => idOf(e[INSTANCE_ID]);
export const actorIdOf = (e: Entry) => idOf(e[ACTOR_HASH]);

export function spotOf(e: Entry): Spot {
  const t = e[TRANS];
  return Array.isArray(t) ? t.map((v) => (typeof v === "number" ? v : 0)) : [0, 0, 0];
}

export function nameOf(e: Entry): string {
  const name = e[NAME];
  return typeof name === "string" ? name : "";
}

export function numberOf(e: Entry, key: string, otherwise = 0): number {
  const v = e[key];
  return typeof v === "number" ? v : otherwise;
}

export const typeOf = (e: Entry) => numberOf(e, TYPE);

export function dungeonFloor(page: Entry, at: Spot, roomIndex: unknown): number {
  const ys = floorHeights(page), rooms = entries(page, ROOMS), low = minFloor(page), y = at[Y];
  const below = ys.flatMap((t, j) => (t <= y ? [j] : []));
  let floor = below.length ? below.reduce((a, j) => (ys[j] > ys[a] ? j : a))
    : ys.reduce((a, t, j) => (t < ys[a] ? j : a), 0);
  const room = typeof roomIndex === "number" && roomIndex >= 0 && roomIndex < rooms.length ? rooms[roomIndex] : null;
  const own = room && Array.isArray(room[FLOORS]) ? room[FLOORS] : [];
  if (own.length === 1 && typeof own[0] === "number" && own[0] - low >= 0 && own[0] - low < ys.length)
    floor = own[0] - low;
  return floor;
}

const coordinate = (t: BymlValue[], i: number) => (typeof t[i] === "number" ? t[i] : 0);

export function survey(page: Entry): Float64Array {
  const xz: number[] = [], stack: BymlValue[] = [page];
  while (stack.length) {
    const v = stack.pop();
    if (Array.isArray(v)) {
      for (let i = v.length - 1; i >= 0; i--)
        stack.push(v[i]);
    } else if (isEntry(v)) {
      const t = v[TRANS];
      if (TRANS in v)
        xz.push(Array.isArray(t) ? coordinate(t, X) : 0, Array.isArray(t) ? coordinate(t, Z) : 0);
      const values = Object.values(v);
      for (let i = values.length - 1; i >= 0; i--)
        stack.push(values[i]);
    }
  }
  return Float64Array.from(xz);
}
