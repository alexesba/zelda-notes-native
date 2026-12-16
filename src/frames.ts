import type { Frame } from "longshot";
import { update } from "longshot/game";
import { guard, type Guard } from "./log.ts";

type OnFrame = (f: Frame) => void;
const users: OnFrame[] = [];
const oneAFrame: (() => void)[] = [];
let startingFrame = true;

export function everyFrameIn(guarded: Guard, onFrame: OnFrame) {
  users.push((f) => guarded(() => onFrame(f)));
}

export function everyFrameUntilError(what: string, onFrame: OnFrame, stop: () => void) {
  everyFrameIn(guard(what, stop), onFrame);
}

export function aloneInAFrame(work: () => void) {
  oneAFrame.push(work);
}

update.on((f) => {
  try {
    if (!startingFrame)
      oneAFrame.shift()?.();
  } finally {
    startingFrame = false;
    for (const user of users)
      user(f);
  }
});
