import type { Frame } from "longshot";
import { frame } from "longshot/game";
import { guard, type Guard } from "./log.ts";

type OnFrame = (f: Frame) => void;
const users: OnFrame[] = [];

export function everyFrameIn(guarded: Guard, onFrame: OnFrame) {
  users.push((f) => guarded(() => onFrame(f)));
}

export function everyFrameUntilError(what: string, onFrame: OnFrame, stop: () => void = () => {}) {
  everyFrameIn(guard(what, stop), onFrame);
}

frame.on((f) => {
  for (const user of users)
    user(f);
});
