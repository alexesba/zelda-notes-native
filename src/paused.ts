import { paused, state } from "longshot/game";

let isPaused = state().mode === "paused";

paused.on((e) => {
  isPaused = e.game;
});

export function gamePaused(): boolean {
  return isPaused;
}
