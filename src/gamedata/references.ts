const NAME = "[A-Za-z0-9_]+";
const PLACEMENT = new RegExp(`^@(${NAME}):(${NAME})(?::([1-9][0-9]*))?$`);
const ENTRY = new RegExp(`^@MapParam/(${NAME})/(${NAME}):([1-9][0-9]*)$`);

export type PlacementRef = { map: string; actor: string; rank: number | null };
export type EntryRef = { page: string; list: string; rank: number };

export function placementRef(text: string): PlacementRef | null {
  const found = PLACEMENT.exec(text);
  return found ? { map: found[1], actor: found[2], rank: found[3] ? Number(found[3]) : null } : null;
}

export function entryRef(text: string): EntryRef | null {
  const found = ENTRY.exec(text);
  return found ? { page: found[1], list: found[2], rank: Number(found[3]) } : null;
}

export const sortedIds = (ids: readonly string[]) => [...new Set(ids)].sort();

export function ranked(sorted: readonly string[], rank: number | null): string | undefined {
  return rank === null ? (sorted.length === 1 ? sorted[0] : undefined) : sorted[rank - 1];
}
