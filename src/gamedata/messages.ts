import type { Value } from "longshot";
import type { Data, NameSection, Page, Rec } from "../data.ts";

export type Built = { data: Data; complete: boolean };
export type Stage = "reads" | "build" | "layout" | "labels" | "delivery";

export type ToBuilder =
  | { build: true }
  | { file: string; size: number; at: number; bytes: string }
  | { filesSent: true }
  | { flags: boolean[] }
  | { go: true };

export type FromBuilder =
  | { took: true }
  | { progress: [stage: Stage, share: number] }
  | { askFlags: string[] }
  | { pause: true }
  | { records: Rec[] }
  | { pages: [string, Page][] }
  | { done: Record<string, NameSection>; complete: boolean }
  | { failed: string };

export const asValue = (message: ToBuilder | FromBuilder) => message as unknown as Value;
