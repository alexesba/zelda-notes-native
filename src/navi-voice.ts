import type { Subscription } from "longshot";
import navi from "longshot/navi";
import { after, now } from "longshot/time";
import { orIfRefused, warnOnce } from "./log.ts";
import { naviKey } from "./option-list.ts";
import { choiceOf } from "./options.ts";

type Call = "navi_near" | "navi_arrive";

const SAY_GAP_MS = 2000, LATE_MOST_MS = 500, MS_A_SECOND = 1000;
let lines: ReadonlySet<string> | null = null;
let lastSaid = -Infinity;
let waiting: Subscription | null = null;

function hasLine(key: string): boolean {
  lines ??= new Set(navi.lines());
  return lines.has(key);
}

function lineOf(call: Call): string | null {
  const key = naviKey(choiceOf(call));
  return key && hasLine(key) ? key : null;
}

function sayLine(key: string): boolean {
  const said = orIfRefused(() => navi.say(key), (e) => {
    warnOnce("navi", `Navi can't be asked for ${key}`, e);
    return false;
  });
  if (said)
    lastSaid = now();
  return said;
}

export function naviSay(call: Call): boolean {
  const key = lineOf(call);
  return key !== null && sayLine(key);
}

export function previewNaviSay(call: Call) {
  waiting?.off();
  waiting = null;
  const key = lineOf(call);
  if (key === null || sayLine(key))
    return;
  const free = lastSaid + SAY_GAP_MS, giveUp = free + LATE_MOST_MS;
  const sayWhenFree = () => {
    waiting = sayLine(key) || now() >= giveUp ? null : after(0, sayWhenFree);
  };
  waiting = after(Math.max(0, free - now()) / MS_A_SECOND, sayWhenFree);
}
