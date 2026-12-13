import { PLACE_FILL, PLACE_TABLE, whenData } from "./data.ts";
import { readView, writeGame } from "./game-memory.ts";
import { iconsLive } from "./table.ts";

type Due = "check" | "write" | "ready" | null;

const { at: AT, ready: READY } = PLACE_FILL;
let due: Due = null;
let touched = false;

function write(address: number, bytes: Uint8Array): boolean {
  touched = true;
  return writeGame(address, bytes);
}

const steps = {
  check: (): Due => (readView(AT + READY, 1)?.getUint8(0) === 0 ? steps.write()
    : write(AT + READY, new Uint8Array([0])) ? "write" : "check"),
  write: (): Due => {
    const table = PLACE_TABLE.slice();
    table[READY] = 0;
    return write(AT, table) ? "ready" : "write";
  },
  ready: (): Due => (write(AT + READY, PLACE_TABLE.subarray(READY, READY + 1)) ? null : "ready"),
};

export function syncPlaceTable() {
  if (due && iconsLive())
    due = steps[due]();
}

export function clearPlaceTable() {
  due = null;
  if (touched && !writeGame(AT + READY, new Uint8Array([0])))
    throw new Error("the map's place table can't be switched off this frame: it stays as it was written");
}

whenData(() => {
  due = "check";
});
