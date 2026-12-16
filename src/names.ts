import { read } from "longshot/content";
import { lang } from "longshot/i18n";
import { NAME_SECTIONS, whenData } from "./data.ts";
import { warnOnce } from "./log.ts";

type Label = { file: string; label: string };
const READS_AT_ONCE = 16;
let labels = new Map<string, Label>();
const names = new Map<string, string>();
let namesLanguage = "";
let namesChanged = 0;
let reading = false;
let readsStarted = 0;

const gameLanguage = () => (lang().split("-")[0] === "ru" ? "ru" : "en");

function unread(e: unknown) {
  warnOnce("names", "the game's names can't be read, their ids instead", e);
}

async function readAll(language: string) {
  const run = ++readsStarted, current = () => run === readsStarted;
  names.clear();
  namesChanged++;
  namesLanguage = language;
  const all = [...labels];
  reading = true;
  try {
    for (let i = 0; i < all.length && current(); i += READS_AT_ONCE)
      await Promise.all(all.slice(i, i + READS_AT_ONCE).map(([key, { file, label }]) =>
        read.text(file, label, { language }).then((v) => {
          if (v && current()) {
            names.set(key, v);
            namesChanged++;
          }
        }, unread)));
  } catch (e) {
    unread(e);
  } finally {
    if (current())
      reading = false;
  }
}

export function gameName(key: string): string | undefined {
  if (!labels.has(key))
    return undefined;
  if (gameLanguage() !== namesLanguage)
    readAll(gameLanguage());
  return names.get(key) ?? "";
}

export function namesRead(most: number): { reading: boolean; read: number; all: number; unnamed: string[] } {
  const unnamed: string[] = [];
  for (const key of labels.keys())
    if (unnamed.length < most && !names.has(key))
      unnamed.push(key);
  return { reading, read: names.size, all: labels.size, unnamed };
}

export function namesVersion(): number {
  return namesChanged;
}

whenData(() => {
  labels = new Map();
  for (const [section, { file, labels: inFile }] of Object.entries(NAME_SECTIONS))
    for (const [id, label] of Object.entries(inFile))
      labels.set(`${section}.${id}`, { file, label });
  readAll(gameLanguage());
});
