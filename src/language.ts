import { lang } from "longshot/i18n";
import { signal } from "./signal.ts";

const changed = signal();
let language = lang();

export function menuLanguage(): string {
  return language;
}

export function onMenuLanguage(listener: () => void) {
  changed.on(listener);
}

export function followMenuLanguage() {
  const now = lang();
  if (now === language)
    return;
  language = now;
  changed.emit();
}
