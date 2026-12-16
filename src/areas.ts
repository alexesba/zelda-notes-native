import { isCollectible, PAGES, record, type Collectible } from "./data.ts";
import { isOn } from "./options.ts";
import { isDone } from "./status.ts";
import { regionName, textOrEmpty } from "./texts.ts";

type Total = { found: number; total: number };

function areaTotal(page: string, kind: Collectible): Total | null {
  let found = 0, total = 0;
  for (const [id] of PAGES[page]?.collect ?? []) {
    const r = record(id);
    if (r?.kind === kind) {
      total++;
      found += isDone(r) ? 1 : 0;
    }
  }
  return total ? { found, total } : null;
}

export function areaLine(page: string, kind: string): string {
  const area = regionName(page);
  const n = area && isCollectible(kind) && isOn("totals") ? areaTotal(page, kind) : null;
  return n ? textOrEmpty(`map.areaTotal.${kind}`, { area, found: `${n.found}`, total: `${n.total}` }) : "";
}
