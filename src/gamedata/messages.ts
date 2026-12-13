import type { Value } from "longshot";
import type { NameSection, Page, Rec } from "../data.ts";
import type { Raw } from "./placements.ts";

export type Found = [key: string, found: string | null][];
export type Labelled = { pictures: Found; names: Found; persons: Found };
export type Stage = "rows" | "reads" | "files" | "build" | "layout" | "labels" | "delivery";

export const FLAG_HASHES = "flag hashes";

export type ToBuilder =
  | { read: string; raws: readonly Raw[] }
  | { file: string; size: number; at: number; bytes: string }
  | { hash: true }
  | { build: true }
  | { labels: Labelled }
  | { go: true };

export type FromBuilder =
  | { took: true }
  | { hashed: string }
  | { progress: [stage: Stage, share: number] }
  | { askLabels: { items: string[]; people: string[]; pictures: boolean } }
  | { pause: true }
  | { records: Rec[] }
  | { pages: [string, Page][] }
  | { table: string; size: number; at: number }
  | { done: Record<string, NameSection> }
  | { failed: string };

export const asValue = (message: ToBuilder | FromBuilder) => message as unknown as Value;
