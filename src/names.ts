import { read } from "longshot/content";
import { lang, langs } from "longshot/i18n";
import { RECORDS, whenData, type Prize, type Rec } from "./data.ts";
import { GAME } from "./gamedata/table.ts";
import { warnOnce, whenRefused } from "./log.ts";

type Reader = (actor: string, language: string) => Promise<string | null>;
const READS_AT_ONCE = 16;
const names = new Map<string, string>();
let readers = new Map<string, Reader>();
let namesLanguage = "";
let namesChanged = 0;
let reading = false;
let readsStarted = 0;

const ownLanguages = langs();

function gameLanguage() {
  const now = lang();
  return [now, now.split("-")[0]].find((code) => ownLanguages.includes(code)) ?? "en";
}

const itemName: Reader = async (actor, language) => (await read.item(actor, { language }))?.name ?? null;

const personText = (actor: string, language: string) => read.text(GAME.npc, `${actor}${GAME.nameSuffix}`,
  { language });

const personName: Reader = async (actor, language) => {
  const alias = (await read.item(actor, { language }))?.alias;
  return (alias ? await personText(alias, language) : null) ?? personText(actor, language);
};

function wantItem(actor: string | undefined) {
  if (actor)
    readers.set(actor, itemName);
}

function wantPrizes(prizes: readonly Prize[] | undefined) {
  if (prizes)
    for (const p of prizes)
      if (!p.stock) {
        wantItem(p.item);
        wantItem(p.or?.item);
      }
}

function wantNamesOf(r: Rec) {
  wantItem(r.drop);
  wantItem(r.instead?.has);
  wantItem(r.instead?.item);
  wantPrizes(r.prizes);
  wantPrizes(r.bottle?.prizes);
  for (const kind in r.counts)
    if (kind.startsWith(GAME.rupee))
      wantItem(kind);
  if (r.shop)
    for (const v of r.shop)
      for (const it of v.items)
        wantItem(it.item);
  if (r.who)
    readers.set(r.who, personName);
}

const unread = whenRefused((e) => warnOnce("names", "the game's names can't be read, the mod's own words instead", e));

async function readAll(language: string) {
  const run = ++readsStarted, current = () => run === readsStarted;
  names.clear();
  namesChanged++;
  namesLanguage = language;
  const all = [...readers];
  reading = true;
  try {
    for (let i = 0; i < all.length && current(); i += READS_AT_ONCE)
      await Promise.all(all.slice(i, i + READS_AT_ONCE).map(([actor, nameOf]) =>
        nameOf(actor, language).then((v) => {
          if (current()) {
            names.set(actor, v ?? "");
            namesChanged++;
          }
        }, unread)));
  } finally {
    if (current())
      reading = false;
  }
}

export function gameName(actor: string): string | undefined {
  if (!readers.has(actor))
    return undefined;
  if (gameLanguage() !== namesLanguage)
    readAll(gameLanguage());
  return names.get(actor) ?? "";
}

export function namesRead(most: number):
  { reading: boolean; read: number; all: number; unnamed: string[]; nameless: string[] } {
  const unnamed: string[] = [], nameless: string[] = [];
  for (const actor of readers.keys()) {
    const name = names.get(actor);
    if (name === undefined && unnamed.length < most)
      unnamed.push(actor);
    else if (name === "" && nameless.length < most)
      nameless.push(actor);
  }
  return { reading, read: names.size, all: readers.size, unnamed, nameless };
}

export function namesVersion(): number {
  return namesChanged;
}

whenData(() => {
  readers = new Map();
  for (const r of RECORDS)
    wantNamesOf(r);
  readAll(gameLanguage());
});
