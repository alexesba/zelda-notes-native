import { distXz } from "./layout.ts";
import type { Entry, Survey } from "./mapparam.ts";
import type { LayoutRules, Spot } from "./table.ts";

type Area = [x0: number, x1: number, z0: number, z1: number];
const NO_EXTRA = [0, 0, 0, 0];

export function ageOf(page: string): string {
  const i = page.indexOf("_");
  return i < 0 ? "" : page.slice(i + 1);
}

export const areaOf = (page: string) => page.split("_")[0];

export function pageLevel(page: string, rules: LayoutRules): string {
  const area = areaOf(page), whole = Object.keys(rules.split).find((big) => rules.split[big].includes(area));
  return whole ? `${whole}_${ageOf(page)}` : page;
}

export const normalDungeon = (page: string, rules: LayoutRules) =>
  page.endsWith(rules.masterQuest) ? page.slice(0, -rules.masterQuest.length) : page;

export class PageAreas {
  readonly #areas = new Map<string, Area>();

  constructor(readonly pages: ReadonlyMap<string, Entry>, readonly surveys: ReadonlyMap<string, Survey>,
    readonly rules: LayoutRules) {}

  area(page: string): Area {
    let a = this.#areas.get(page);
    if (!a) {
      const xz = this.surveys.get(page)?.points;
      if (!xz)
        throw new Error(`no MapParam page ${page} to bound`);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < xz.length; i += 2) {
        x0 = Math.min(x0, xz[i]);
        x1 = Math.max(x1, xz[i]);
        z0 = Math.min(z0, xz[i + 1]);
        z1 = Math.max(z1, xz[i + 1]);
      }
      const extra = this.rules.areaExtra[areaOf(page)] ?? NO_EXTRA, margin = this.rules.areaMargin;
      a = [x0 - margin - extra[0], x1 + margin + extra[1], z0 - margin - extra[2], z1 + margin + extra[3]];
      this.#areas.set(page, a);
    }
    return a;
  }

  outside(page: string, t: Spot): number {
    const [x0, x1, z0, z1] = this.area(page);
    return Math.max(x0 - t[0], t[0] - x1, z0 - t[2], t[2] - z1, 0);
  }

  pageOf(page: string, t: Spot): string {
    const age = ageOf(page), parts = (this.rules.split[areaOf(page)] ?? []).map((o) => `${o}_${age}`)
      .filter((k) => this.pages.has(k));
    let best: [size: number, key: string] | null = null;
    for (const k of parts) {
      const [x0, x1, z0, z1] = this.area(k), size = (x1 - x0) * (z1 - z0);
      if (x0 <= t[0] && t[0] <= x1 && z0 <= t[2] && t[2] <= z1 && (!best || size < best[0]))
        best = [size, k];
    }
    if (best)
      return best[1];
    if (!parts.length || this.outside(page, t) <= 0)
      return page;
    return [page, ...parts].reduce((a, k) => (this.outside(k, t) < this.outside(a, t) ? k : a));
  }

  drawnAt(anchors: () => readonly Spot[], page: string, t: Spot, kind: string): Spot {
    if (!this.rules.anchored.includes(kind) || this.outside(page, t) <= 0)
      return t;
    const near = anchors().filter((a) => distXz(a, t) < this.rules.warpAnchorNear);
    return near.length ? [...near.reduce((a, q) => (distXz(q, t) < distXz(a, t) ? q : a))] : t;
  }

  far(page: string, t: Spot): boolean {
    return this.outside(page, t) > this.rules.offPage;
  }
}
