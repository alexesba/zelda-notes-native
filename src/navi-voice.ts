import navi from "longshot/navi";
import { orIfRefused, warnOnce } from "./log.ts";
import { naviKey } from "./option-list.ts";
import { choiceOf } from "./options.ts";

let lines: ReadonlySet<string> | null = null;

function hasLine(key: string): boolean {
  lines ??= new Set(navi.lines());
  return lines.has(key);
}

export function naviSay(call: "navi_near" | "navi_arrive"): boolean {
  const key = naviKey(choiceOf(call));
  if (!key || !hasLine(key))
    return false;
  orIfRefused(() => {
    navi.say(key);
  }, (e) => warnOnce("navi", `Navi can't be asked for ${key}`, e));
  return true;
}
