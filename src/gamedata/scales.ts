import { entries, type Entry, isDungeon, isEntry, numberOf } from "./mapparam.ts";
import { normalDungeon } from "./page-areas.ts";
import type { LayoutRules } from "./table.ts";

export const CAPTURES = "MapCaptureParamArray", MENUS = "MapMenuParamArray";
const BANC = "BancName", CHANGE = "ChangeBancInfo", CAMERA = "CameraPos", HEIGHT = "Height";

function names(menu: Entry): string[] {
  const own = menu[BANC], changed = entries(menu, CHANGE).map((c) => c[BANC]);
  return [...(Array.isArray(own) ? own : []), ...changed].filter((n): n is string => typeof n === "string");
}

export class Scales {
  constructor(readonly captures: readonly Entry[], readonly menus: readonly Entry[], readonly rules: LayoutRules) {}

  of(page: string, value: Entry, xz: Float64Array): number | null {
    const captures = this.captures, base = normalDungeon(page, this.rules), floors = isDungeon(value);
    const drawn = (i: number) => i < captures.length && numberOf(captures[i], HEIGHT) > 0;
    let named = this.menus.flatMap((m, i) => (names(m).includes(base) && drawn(i) ? [i] : []));
    if (!named.length)
      named = captures.flatMap((c, i) => (i >= this.menus.length && CAMERA in c && !!c.IsDungeon === floors &&
        drawn(i) ? [i] : []));
    if (!named.length)
      return null;
    const at = xz.length ? xz : new Float64Array(2), n = at.length / 2;
    let sx = 0, sz = 0;
    for (let i = 0; i < at.length; i += 2) {
      sx += at[i];
      sz += at[i + 1];
    }
    const mx = sx / n, mz = sz / n;
    const fit = (i: number): [number, number] => {
      const c = captures[i], camera = isEntry(c[CAMERA]) ? c[CAMERA] : {}, h = numberOf(c, HEIGHT);
      const x = numberOf(camera, "X"), z = numberOf(camera, "Z");
      let inside = 0;
      for (let k = 0; k < at.length; k += 2)
        if (Math.abs(at[k] - x) <= h / 2 && Math.abs(at[k + 1] - z) <= h / 2)
          inside++;
      return [-inside / n, Math.hypot(mx - x, mz - z)];
    };
    const fits = named.map((i) => [i, ...fit(i)] as const);
    const [best] = fits.reduce((a, f) => (f[1] < a[1] || (f[1] === a[1] && f[2] < a[2]) ? f : a));
    return this.rules.pausePx / numberOf(captures[best], HEIGHT);
  }
}
