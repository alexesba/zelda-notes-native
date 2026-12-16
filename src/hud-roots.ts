import { t } from "longshot/i18n";
import { registry } from "longshot/mods";
import { onMenuLanguage } from "./language.ts";

export const HUD_ROOTS = { panel: "pointer-panel", pins: "pin-list", notice: "notice", reading: "reading" };
let entries: { remove(): void }[] = [];

function nameInMenuLanguage() {
  for (const entry of entries)
    entry.remove();
  const layoutNames = registry("hud");
  entries = Object.entries(HUD_ROOTS).map(([root, id]) => layoutNames.add({ id, label: t(`hud.${root}`) }));
}

export function nameHudRoots() {
  nameInMenuLanguage();
  onMenuLanguage(nameInMenuLanguage);
}
