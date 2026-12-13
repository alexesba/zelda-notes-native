import { after, now } from "longshot/time";

const SLICE_MS = 0.8, UNITS_A_FRAME = 2;
let sliceStart = now(), units = 0;
let frameComing: Promise<void> | null = null;

export function nextFrame(): Promise<void> {
  if (!frameComing) {
    frameComing = new Promise<void>((go) => after(0, () => {
      frameComing = null;
      sliceStart = now();
      units = 0;
      go();
    }));
    frameComing.catch(() => {
      frameComing = null;
    });
  }
  return frameComing;
}

export async function turn(weight = 1) {
  while (now() - sliceStart >= SLICE_MS || (units > 0 && units + weight > UNITS_A_FRAME))
    await nextFrame();
  units += weight;
}

export const turnAlone = () => turn(UNITS_A_FRAME);

export async function until(ready: () => boolean) {
  while (!ready())
    await nextFrame();
}

export async function inStepsOf(length: number, work: (i: number) => void, perStep = 1) {
  for (let i = 0; i < length; i += perStep) {
    await turn();
    for (let k = i; k < Math.min(length, i + perStep); k++)
      work(k);
  }
}

export const inSteps = <T>(items: readonly T[], work: (item: T) => void, perStep = 1) =>
  inStepsOf(items.length, (i) => work(items[i]), perStep);
