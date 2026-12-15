import { LongshotError } from "longshot";
import longshotLog from "longshot/log";

const MOST_REFUSALS = 64, LINE_BYTES = 239, ELLIPSIS = "…";
const PATH = /(?:[A-Za-z]:[\\/]|\\\\|\/(?:home|Users|mnt|media|tmp|var|private)\/)[^\n"]*?(?=: |["\n]|$)/g;
const warned = new Set<string>();
const refusals = new Map<string, string>();
const leftOut = new Set<string>();

export function described(e: unknown): string {
  return e instanceof Error && !(e instanceof LongshotError) && e.stack ? `${e}\n${e.stack}` : `${e}`;
}

function keepRefusal(what: string, e: LongshotError) {
  if (refusals.has(what) || refusals.size < MOST_REFUSALS)
    refusals.set(what, `${e}`);
  else
    leftOut.add(what);
}

export function refusalsNow(): { list: [what: string, why: string][]; leftOut: number } {
  return { list: [...refusals], leftOut: leftOut.size };
}

const utf8Bytes = (c: string) => {
  const cp = c.codePointAt(0) ?? 0;
  return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
};

export function fitLogLine(text: string): string {
  const line = text.replace(PATH, ELLIPSIS);
  let bytes = 0, fits = 0;
  for (const c of line) {
    bytes += utf8Bytes(c);
    if (bytes <= LINE_BYTES - utf8Bytes(ELLIPSIS))
      fits += c.length;
  }
  return bytes > LINE_BYTES ? `${line.slice(0, fits)}${ELLIPSIS}` : line;
}

export function debug(line: string) {
  longshotLog.debug(line);
}

export function info(line: string) {
  longshotLog.info(line);
}

export function warn(what: string, e?: unknown) {
  if (e instanceof LongshotError)
    keepRefusal(what, e);
  longshotLog.warn(e === undefined ? what : `${what}: ${described(e)}`);
}

export function warnOnce(key: string, what: string, e?: unknown) {
  if (warned.has(key))
    return;
  warned.add(key);
  warn(what, e);
}

export function orIfRefused<T>(run: () => T, refused: (e: LongshotError) => T): T {
  try {
    return run();
  } catch (e) {
    if (!(e instanceof LongshotError))
      throw e;
    return refused(e);
  }
}

export function whenRefused<T>(refused: (e: LongshotError) => T): (e: unknown) => T {
  return (e) => {
    if (!(e instanceof LongshotError))
      throw e;
    return refused(e);
  };
}

export function orWarn<T>(what: string, run: () => T): T | undefined {
  return orIfRefused<T | undefined>(run, (e) => {
    warn(what, e);
    return undefined;
  });
}

export type Guard = (work: () => void) => void;

export function guard(what: string, stop: () => void): Guard {
  let on = true;
  return (work) => {
    if (!on)
      return;
    try {
      work();
    } catch (e) {
      on = false;
      warn(`${what} switched off after an error`, e);
      try {
        stop();
      } catch (left) {
        warn(`${what} not wholly cleared away`, left);
      }
    }
  };
}
