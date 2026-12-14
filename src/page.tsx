import { lang, t } from "longshot/i18n";
import { Box, mount, styles, Text, useSyncExternalStore, type Mounted } from "longshot/ui";
import { Checkbox, Choice, Column, Field, Section } from "longshot/ui/kit";
import { aloneInAFrame } from "./frames.ts";
import { masterOn, onMaster } from "./master.ts";
import { isNaviCall, NAVI_REST_S, naviPreview, naviPreviewed, naviResting, onNaviRest } from "./navi-voice.ts";
import { HIDE_DONE, PRESETS, SECTIONS, THIS_AGE, type ChoiceOption, type Option,
  type ToggleOption } from "./option-list.ts";
import { applyPreset, choiceOf, isOn, onOpt, presetNow, sectionOn, setOpts } from "./options.ts";

const SECTIONS_A_FRAME = 2;
const SWEEP_TALL_PX = 2000, SWEEP_OPACITY = 0.3;
const naviRow = styles({
  field: { padding: { left: 0 }, alignItems: "stretch", overflow: "clip" },
  inside: { flexGrow: 1, flexDirection: "row", alignItems: "center", gap: "$space.4", padding: { left: "$space.3" } },
  label: { flexShrink: 1, flexGrow: 1, minSize: { width: 0 }, color: "$ink" },
  control: { flexDirection: "column", flexShrink: 0, size: { width: "55%" }, minSize: { width: 280 },
    margin: { left: "auto" } },
  sweep: { position: "absolute", inset: { left: 0, right: 0, top: 0, bottom: 0 }, flexDirection: "row",
    alignItems: "center", justifyContent: "end" },
  growing: { flexDirection: "row", flexShrink: 0, size: { width: "200%", height: SWEEP_TALL_PX },
    enter: { scale: 0, duration: NAVI_REST_S, easing: "linear" } },
  before: { flexGrow: 1 },
  swept: { flexGrow: 1, background: "$accent", opacity: SWEEP_OPACITY },
});

type RowProps<O, V> = { o: O; value: V; off: boolean; language: string };

function ToggleRow({ o, value, off }: RowProps<ToggleOption, boolean>) {
  const label = t(`page.opt.${o.id}.l`), help = t(`page.opt.${o.id}.h`);
  return (
    <Field label={label}>
      <Checkbox labelled={false} focusKey={`opt:${o.id}`} label={label} help={help} value={value} disabled={off}
        onChange={(v) => setOpts({ [o.id]: v })} onReset={() => setOpts({ [o.id]: o.def })} />
    </Field>
  );
}

function choiceControl(o: ChoiceOption, value: number, label: string, disabled: boolean) {
  const options = o.values.map((v) => t(`page.choices.${o.choices}.${v}`)), at = Math.max(0, o.values.indexOf(value));
  const pick = (i: number) => {
    setOpts({ [o.id]: o.values[i] });
    if (isNaviCall(o.id))
      naviPreview(o.id);
  };
  return <Choice focusKey={`opt:${o.id}`} label={label} help={t(`page.opt.${o.id}.h`)} value={at} disabled={disabled}
    options={options} onChange={pick} onReset={() => setOpts({ [o.id]: o.def })} />;
}

function ChoiceRow({ o, value, off }: RowProps<ChoiceOption, number>) {
  const label = t(`page.opt.${o.id}.l`);
  return <Field label={label}>{choiceControl(o, value, label, off)}</Field>;
}

function NaviChoiceRow({ o, value, off }: RowProps<ChoiceOption, number>) {
  const waiting = useSyncExternalStore(onNaviRest, naviResting);
  const filling = useSyncExternalStore(onNaviRest, naviPreviewed) === o.id;
  const label = t(`page.opt.${o.id}.l`);
  return (
    <Field style={naviRow.field}>
      {filling ? <NaviRestSweep /> : null}
      <Box style={naviRow.inside}>
        <Text style={naviRow.label} maxLines={1}>{label}</Text>
        <Box style={naviRow.control}>{choiceControl(o, value, label, off || waiting)}</Box>
      </Box>
    </Field>
  );
}

function NaviRestSweep() {
  return (
    <Box style={naviRow.sweep}>
      <Box style={naviRow.growing}>
        <Box style={naviRow.before} />
        <Box style={naviRow.swept} />
      </Box>
    </Box>
  );
}

function row(o: Option, off: boolean, language: string) {
  if (!("choices" in o))
    return <ToggleRow key={o.id} o={o} value={isOn(o.id)} off={off} language={language} />;
  const Row = isNaviCall(o.id) ? NaviChoiceRow : ChoiceRow;
  return <Row key={o.id} o={o} value={choiceOf(o.id)} off={off} language={language} />;
}

function OptionsPage({ sections, language }: { optionsVersion: number; sections: number; language: string }) {
  const preset = presetNow();
  const label = t("page.preset.l");
  const off = !masterOn();
  return (
    <Column>
      <Field label={label}>
        <Choice focusKey="opt:preset" label={label} help={t("page.preset.h")}
          options={[...PRESETS.map((p) => t(`page.preset.${p.id}`)), t("page.preset.custom")]}
          value={preset < 0 ? PRESETS.length : preset} onChange={(i) => applyPreset(i)} disabled={off} />
      </Field>
      {row(HIDE_DONE, off, language)}
      {row(THIS_AGE, off, language)}
      {SECTIONS.slice(0, sections).map((s) => {
        const n = sectionOn(s.id);
        return (
          <Section key={s.id} id={`zelda-notes-${s.id}`} title={t(`page.section.${s.id}`)} shut
            value={t("page.sectionOn", { on: `${n.on}`, all: `${n.all}` })}>
            {s.options.map((o) => row(o, off, language))}
          </Section>
        );
      })}
    </Column>
  );
}

let optionsVersion = 0, sectionsBuilt = 0, language = lang();
let page: Mounted | null = null;
const pageNow = () => <OptionsPage optionsVersion={optionsVersion} sections={sectionsBuilt} language={language} />;
const showPage = () => page?.update(pageNow());
const redraw = () => {
  optionsVersion++;
  showPage();
};
aloneInAFrame(() => {
  page = mount(pageNow(), { surface: "settings" });
});
for (let i = 0; i < SECTIONS.length; i += SECTIONS_A_FRAME)
  aloneInAFrame(() => {
    sectionsBuilt += SECTIONS_A_FRAME;
    showPage();
  });

export function followPageLanguage() {
  const now = lang();
  if (now === language)
    return;
  language = now;
  showPage();
}

onOpt(null, redraw);
onMaster(redraw);
