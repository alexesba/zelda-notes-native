import type { Subscription } from "longshot";
import navi from "longshot/navi";
import { after } from "longshot/time";
import { orIfRefused, warnOnce } from "./log.ts";
import { naviKey } from "./option-list.ts";
import { choiceOf } from "./options.ts";
import { signal } from "./signal.ts";

export const NAVI_REST_S = 2;
const restChanged = signal();
let lines: ReadonlySet<string> | null = null;
let resting: Subscription | null = null;

export const naviResting = () => resting !== null;
export const onNaviRest = (listener: () => void) => restChanged.on(listener);

function hasLine(key: string): boolean {
  lines ??= new Set(navi.lines());
  return lines.has(key);
}

function rest() {
  resting?.off();
  resting = after(NAVI_REST_S, () => {
    resting = null;
    restChanged.emit();
  });
  restChanged.emit();
}

export function naviSay(call: "navi_near" | "navi_arrive"): boolean {
  const key = naviKey(choiceOf(call));
  if (!key || !hasLine(key))
    return false;
  const said = orIfRefused(() => navi.say(key), (e) => {
    warnOnce("navi", `Navi can't be asked for ${key}`, e);
    return false;
  });
  if (said)
    rest();
  return said;
}
