import type { Value } from "longshot";
import { global } from "longshot/storage";
import type { Data, NameSection, Page, Rec } from "../data.ts";
import { orIfRefused, warn, whenRefused } from "../log.ts";
import { turn, turnAlone } from "./steps.ts";
import { MOD_VERSION } from "./table.ts";

export type Key = { reads: string; modVersion: string; recordParts: number; pageParts: number };

const STORED = "gamedata/", KEY = `${STORED}key`, NAMES = `${STORED}names`;
const PARTS = { records: `${STORED}records/`, pages: `${STORED}pages/` };
const RECORDS_A_VALUE = 20, PAGES_A_VALUE = 2;

function chunks<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}

function parts<T>(get: (name: string) => Value | null, prefix: string, count: number,
  is: (v: unknown) => v is T): T[] | null {
  const all: T[] = [];
  for (let i = 0; i < count; i++) {
    const part = get(`${prefix}${i}`);
    if (!Array.isArray(part))
      return null;
    for (const item of part) {
      if (!is(item))
        return null;
      all.push(item);
    }
  }
  return all;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";
const isText = (v: unknown) => typeof v === "string";
const isRecord = (r: unknown): r is Rec => isObject(r) && isText(r.id) && isText(r.kind);
const isCount = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0;
const areNames = (l: unknown) => Array.isArray(l) && l.every(isText);
const areLists = (l: unknown) => Array.isArray(l) && l.every(Array.isArray);
const isPageData = (pg: unknown) => isObject(pg) && areNames(pg.list) && Array.isArray(pg.floors) &&
  pg.floors.every(areNames) && [pg.collect, pg.chests].every((spots) => spots === undefined || areLists(spots));
const isPage = (p: unknown): p is [string, Page] =>
  Array.isArray(p) && p.length === 2 && isText(p[0]) && isPageData(p[1]);
const isNameSection = (s: unknown) => isObject(s) && isText(s.file) && isObject(s.labels) &&
  Object.values(s.labels).every(isText);
const areNameSections = (n: unknown): n is Record<string, NameSection> => isObject(n) &&
  Object.values(n).every(isNameSection);
const isKey = (k: unknown): k is Key => isObject(k) && [k.reads, k.modVersion].every(isText) &&
  isCount(k.recordParts) && isCount(k.pageParts);

export function storedCopy(get: (name: string) => Value | null, reads: string): Data | null {
  const key = get(KEY);
  if (!isKey(key) || key.reads !== reads || key.modVersion !== MOD_VERSION)
    return null;
  const records = parts(get, PARTS.records, key.recordParts, isRecord);
  const pages = parts(get, PARTS.pages, key.pageParts, isPage);
  const names = get(NAMES);
  return records && pages && areNameSections(names) ? { records, pages: Object.fromEntries(pages), names } : null;
}

export function cachedCopy(reads: string): Data | null {
  return orIfRefused(() => storedCopy((name) => global.get(name), reads), (e) => {
    warn("the stored map data can't be read: read from the game again", e);
    return null;
  });
}

type Stored = [name: string, value: Value];

export function storedValues(data: Data, reads: string): { parts: Stored[]; key: Stored } {
  const records = chunks(data.records, RECORDS_A_VALUE), pages = chunks(Object.entries(data.pages), PAGES_A_VALUE);
  const key: Key = { reads, modVersion: MOD_VERSION, recordParts: records.length, pageParts: pages.length };
  const parts = [...records.map((r, i) => [`${PARTS.records}${i}`, r] as const),
    ...pages.map((p, i) => [`${PARTS.pages}${i}`, p] as const), [NAMES, data.names] as const];
  return { parts: parts.map(([name, value]): Stored => [name, value as unknown as Value]),
    key: [KEY, key as unknown as Value] };
}

export async function store(data: Data, reads: string) {
  try {
    const { parts, key } = storedValues(data, reads);
    global.remove(KEY);
    for (const [name, value] of parts) {
      await turnAlone();
      global.set(name, value);
    }
    const kept = new Set(parts.map(([name]) => name));
    await turn();
    for (const name of global.keys())
      if (name.startsWith(STORED) && !kept.has(name))
        global.remove(name);
    global.set(...key);
  } catch (e) {
    whenRefused(() => warn("the map data read from the game can't be kept: it is read again at the next start", e))(e);
  }
}
