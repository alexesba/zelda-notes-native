import areas from "../../data/areas.json" with { type: "json" };
import reference from "../../data/records.json" with { type: "json" };
import type { Cat, KindName, Prize } from "../data.ts";

export type Spot = number[];
type Sold = { item: string; fewest?: 1; or?: { item: string; flags: string[]; all?: 1 } };
export type RowPrize = Prize | { buy: string };
type RowVersion = { pages: string[]; when?: string; not?: boolean; exp?: boolean; keeper?: string;
  soldOut?: string[]; stock?: string[] };
export type Row = {
  id: string;
  kind: KindName;
  ref?: string;
  refs?: string[];
  at?: string;
  ats?: string[];
  by?: number[];
  drawn?: number[];
  ownPage?: 1;
  inside?: Record<string, string[]>;
  prizes?: RowPrize[];
  shop?: RowVersion[];
  once?: string;
  sells?: Sold[];
  bottle?: { flags: string[]; ref: string };
  members?: string[];
  cat?: Cat;
  song?: number;
  where?: string;
  grave?: 1;
  flag?: string;
  talk?: string;
  usable?: string;
  age?: number;
  needs?: string;
  night?: 1;
  scrubs?: { rec: string; pages?: string[] }[];
  /** Same record drawn again, at a hand spot on another map. */
  marks?: { map: string; at: number[] }[];
};
type Entries = { type?: number; done?: number; tick?: 1 };
export type LayoutRules = {
  pausePx: number; groupPx: number; nudgePx: number; placePx: number; bossPx: number; nudgeEpsilonPx: number;
  sameSpot: number; nudges: number; rings: number; ringWays: number; largestBestSquare: number; badgePx: number[];
  badgeStepPx: number[]; squarePx: Record<string, number>; squares: Record<string, { at: string; by: number[] }>;
  bossIconAwayPx: number; containerBesideBossPx: number[]; areaMargin: number; areaExtra: Record<string, number[]>;
  offPage: number; warpAnchor: string; warpAnchorNear: number; anchored: string[]; split: Record<string, string[]>;
  masterQuest: string; grouped: string[]; atGameSpot: string[]; placeKinds: string[]; tallied: string[];
  soldNear: number; heartPiece: string; doneSuffix: string; reward: string; unnumberedLast: number;
  prizeStock: string; entries: Record<KindName, Entries>; songTypes: number[]; tickType: number;
};
type GameNames = {
  mapParam: string; dictionary: string; captures: string; menus: string; pouch: string; npc: string;
  nameSuffix: string; rupee: string; drop: string; checkActor: string;
  substitute: string; roomIndex: string; shopItemIndex: string; stockItems: string[]; itemFlag: string; ware: string;
};
type Areas = { regions: Record<string, number>; bosses: Record<string, string>; compass: string[];
  dungeonMap: string[]; compassOf: Record<string, string> };

export const BUILD: string = reference.build;
export const ROWS = reference.records as unknown as Row[];
export const RULES = reference.layout as unknown as LayoutRules;
export const GAME = reference.game as GameNames;
export const AREAS = areas as Areas;
