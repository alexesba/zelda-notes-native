import { has, type Subscription } from "longshot";
import navi from "longshot/navi";
import { after, now } from "longshot/time";
import { MS_A_SECOND } from "./limits.ts";
import { orIfRefused, warnOnce } from "./log.ts";
import { naviKey } from "./option-list.ts";
import { choiceOf } from "./options.ts";
import { signal } from "./signal.ts";

type Call = "navi_near" | "navi_arrive";

export const NAVI_REST_S = 2;
export const isNaviCall = (id: string): id is Call => id === "navi_near" || id === "navi_arrive";
const restChanged = signal();
let lines: ReadonlySet<string> | null = null;
let resting: Subscription | null = null;
let previewed: Call | null = null;
let restEnds = 0;
let lastChoice: number | null = null;

export const naviResting = () => resting !== null;
export const naviPreviewed = () => previewed;
export const naviRestLeftMs = () => (resting ? Math.max(0, restEnds - now()) : 0);
export const naviLastChoice = () => lastChoice;
export const onNaviRest = (listener: () => void) => restChanged.on(listener);

function hasLine(key: string): boolean {
  lines ??= new Set(has("navi.lines") ? navi.lines() : []);
  return lines.has(key);
}

function rest(row: Call | null) {
  resting?.off();
  previewed = row;
  restEnds = now() + NAVI_REST_S * MS_A_SECOND;
  resting = after(NAVI_REST_S, () => {
    resting = null;
    previewed = null;
    restChanged.emit();
  });
  restChanged.emit();
}

function sayFrom(call: Call, row: Call | null): boolean {
  const choice = choiceOf(call), key = naviKey(choice);
  if (!key || !has("navi.say") || !hasLine(key))
    return false;
  const said = orIfRefused(() => navi.say(key), (e) => {
    warnOnce("navi", `Navi can't be asked for ${key}`, e);
    return false;
  });
  if (said) {
    lastChoice = choice;
    rest(row);
  }
  return said;
}

export const naviSay = (call: Call) => sayFrom(call, null);
export const naviPreview = (call: Call) => sayFrom(call, call);
