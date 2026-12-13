import codePatches from "../../data/code-patches.json" with { type: "json" };
import { hashOf, utf8Bytes } from "./hash.ts";
import type { Spot } from "./table.ts";

export type TableSpot = { id: string; at: Spot; floor: number };
export type TablePlace = { number: number | undefined; type: number; floor: number; x: number; z: number };
export type TablePage = {
  key: string;
  gamePlaces: string[];
  gameChests: number;
  smallestId: string;
  renames: [name: string, number: number][];
  boss: TableSpot | null;
  chests: TableSpot[];
  places: TablePlace[];
};
export type Block = { key: string; hash: number; bytes: Uint8Array };

const F = codePatches.placeTable, NAME_ROOM = codePatches.map.pageNameRoom;
const WORD_BITS = 32, ID_DIGITS = 16;
const TYPES = 1 << (F.icon.floorShift - F.icon.typeShift), FLOORS = 1 << (WORD_BITS - F.icon.floorShift);
const NUMBERS = 1 << F.icon.numberBits;
const SMALLEST_ID = (1n << BigInt(F.names.idBits)).toString(16).padStart(ID_DIGITS, "0");

const aligned = (n: number) => Math.ceil(n / F.align) * F.align;
const fitsFloor = (floor: number) => Number.isInteger(floor) && floor >= -FLOORS / 2 && floor < FLOORS / 2;

function pageProblem(page: TablePage): string | null {
  const mine = page.gamePlaces.find((n) => n.startsWith(F.names.mark));
  const place = page.places.find((p) => p.number === undefined || !Number.isInteger(p.number) || p.number < 0 ||
    p.number >= NUMBERS || !Number.isInteger(p.type) || p.type < 0 || p.type >= TYPES || !fitsFloor(p.floor));
  if (utf8Bytes(page.key).length >= NAME_ROOM)
    return `its name is ${NAME_ROOM} bytes or longer`;
  if (mine !== undefined)
    return `the game names a place there ${mine}, as the mod names its icons`;
  if (page.smallestId && page.smallestId < SMALLEST_ID)
    return `the game's id ${page.smallestId} there is as small as an id the mod gives its icons`;
  if (place)
    return `an icon there (${place.number}, type ${place.type}, floor ${place.floor}) does not fit the table`;
  if (page.gamePlaces.length + page.places.length > F.capacity.places || page.places.length > F.most)
    return `${page.gamePlaces.length} of the game's places and ${page.places.length} of the mod's: more than a map ` +
      "holds";
  if (page.gameChests + page.chests.length > F.capacity.chests || page.chests.length > F.most)
    return `${page.gameChests} of the game's chests and ${page.chests.length} of the mod's: more than a map holds`;
  if ([page.boss, ...page.chests].some((s) => s && !fitsFloor(s.floor)))
    return "a chest or the boss room on no floor the table holds";
  return null;
}

function renamesKept(page: TablePage, warnings: string[]): [hash: number, number: number][] {
  const hashes = page.renames.map(([name]) => hashOf(name)), others = new Map<number, string>();
  for (const name of page.gamePlaces)
    if (!page.renames.some(([renamed]) => renamed === name))
      others.set(hashOf(name), name);
  return page.renames.flatMap(([name, number], i) => {
    const h = hashes[i], clash = h === 0 || hashes.some((g, k) => k !== i && g === h) || others.has(h);
    if (clash || !Number.isInteger(number) || number < 0 || number >= NUMBERS) {
      warnings.push(`${page.key}: the game's place ${name} keeps its own name (its hash is not its own there)`);
      return [];
    }
    return [[h, number]];
  });
}

class Writer {
  readonly bytes: Uint8Array;
  readonly #view: DataView;
  at = 0;

  constructor(size: number) {
    this.bytes = new Uint8Array(size);
    this.#view = new DataView(this.bytes.buffer);
  }

  u32(offset: number, value: number) {
    this.#view.setUint32(this.at + offset, value >>> 0, true);
  }

  f32(offset: number, value: number) {
    this.#view.setFloat32(this.at + offset, value, true);
  }

  spot(s: TableSpot) {
    this.#view.setBigUint64(this.at + F.spot.id, BigInt(`0x${s.id}`), true);
    this.f32(F.spot.x, s.at[0]);
    this.f32(F.spot.y, s.at[1]);
    this.f32(F.spot.z, s.at[2]);
    this.#view.setInt32(this.at + F.spot.floor, s.floor, true);
    this.at += F.spot.size;
  }
}

function sameSpots(places: readonly TablePlace[]): boolean[] {
  return places.map((p, i) => i > 0 && Math.fround(p.x) === Math.fround(places[i - 1].x) &&
    Math.fround(p.z) === Math.fround(places[i - 1].z));
}

export function tableBlock(page: TablePage): { block: Block | null; warnings: string[] } {
  const problem = pageProblem(page);
  if (problem)
    return { block: null, warnings: [`${page.key}: left out of the map's table: ${problem}`] };
  const warnings: string[] = [], renames = renamesKept(page, warnings), same = sameSpots(page.places);
  const spots = page.chests.length + (page.boss ? 1 : 0), shared = same.filter(Boolean).length;
  const w = new Writer(aligned(F.header.size + renames.length * F.entry.size + spots * F.spot.size +
    page.places.length * F.icon.size + (page.places.length - shared) * F.xz.size));
  const counts = { places: page.places.length, renames: renames.length, chests: page.chests.length,
    boss: page.boss ? F.capacity.boss : 0 };
  for (const [name, count] of Object.entries(counts))
    w.bytes[F.header[name as keyof typeof counts]] = count;
  w.at = F.header.size;
  const sections: Record<string, () => void> = {
    renames: () => renames.forEach(([h, number]) => {
      w.u32(F.entry.hash, h);
      w.u32(F.entry.value, number);
      w.at += F.entry.size;
    }),
    boss: () => page.boss && w.spot(page.boss),
    chests: () => page.chests.forEach((s) => w.spot(s)),
    places: () => page.places.forEach((p, i) => {
      w.u32(0, (p.number ?? 0) | (same[i] ? F.icon.sameSpotFlag : 0) | (p.type << F.icon.typeShift) |
        ((p.floor & (FLOORS - 1)) << F.icon.floorShift));
      w.at += F.icon.size;
      if (same[i])
        return;
      w.f32(F.xz.x, p.x);
      w.f32(F.xz.z, p.z);
      w.at += F.xz.size;
    }),
  };
  for (const name of F.sections)
    sections[name]();
  return { block: { key: page.key, hash: hashOf(page.key), bytes: w.bytes }, warnings };
}

export function placeTable(blocks: readonly Block[], allKeys: readonly string[]): { bytes: Uint8Array;
  warnings: string[] } {
  const warnings: string[] = [], hashes = allKeys.map(hashOf);
  let kept = blocks.filter((b) => {
    const shared = allKeys.filter((key, i) => key !== b.key && hashes[i] === b.hash);
    if (shared.length)
      warnings.push(`${b.key}: left out of the map's table: its name hashes as ${shared.join(", ")} do`);
    return !shared.length;
  });
  const size = (list: readonly Block[]) => aligned(F.directory + list.length * F.entry.size) +
    list.reduce((s, b) => s + b.bytes.length, 0);
  while (kept.length && (kept.length > F.most || size(kept) > F.size)) {
    warnings.push(`${kept[kept.length - 1].key}: left out of the map's table: the table is full`);
    kept = kept.slice(0, -1);
  }
  const w = new Writer(size(kept));
  w.bytes[F.ready] = kept.length;
  let offset = aligned(F.directory + kept.length * F.entry.size);
  kept.forEach((b, i) => {
    w.at = F.directory + i * F.entry.size;
    w.u32(F.entry.hash, b.hash);
    w.u32(F.entry.value, offset);
    w.bytes.set(b.bytes, offset);
    offset += b.bytes.length;
  });
  return { bytes: w.bytes, warnings };
}
