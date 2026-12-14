import { t } from "longshot/i18n";
import { Box, mount, styles, Text, type Mounted } from "longshot/ui";
import { Checkbox, Choice, Column, Field, Section } from "longshot/ui/kit";
import { aloneInAFrame } from "./frames.ts";
import { masterOn, onMaster } from "./master.ts";
import { NAVI_REST_S, naviPreview, naviPreviewed, naviResting, onNaviRest } from "./navi-voice.ts";
import { HIDE_DONE, PRESETS, SECTIONS, THIS_AGE, type ChoiceOption, type Option,
  type ToggleOption } from "./option-list.ts";
import { applyPreset, choiceOf, isOn, onOpt, presetNow, sectionOn, setOpts } from "./options.ts";
import { textsVersion } from "./texts.ts";

const SECTIONS_A_FRAME = 2;
const SWEEP_TALL_PX = 2000, SWEEP_OPACITY = 0.3;
const isNaviRow = (id: string): id is "navi_near" | "navi_arrive" => id === "navi_near" || id === "navi_arrive";
const naviRow = styles({
  field: { padding: { left: 0 }, alignItems: "stretch", overflow: "clip" },
  inside: { flexGrow: 1, flexDirection: "row", alignItems: "center", gap: "$space.4", padding: { left: "$space.3" } },
  label: { flexShrink: 1, flexGrow: 1, minSize: { width: 0 }, color: "$ink" },
  control: { flexDirection: "column", flexShrink: 0, size: { width: "55%" }, minSize: { width: 280 },
    margin: { left: "auto" } },
  sweep: { position: "absolute", inset: { left: 0, right: 0, top: 0, bottom: 0 }, flexDirection: "row",
    alignItems: "center", justifyContent: "end" },
  turning: { flexDirection: "row", flexShrink: 0, size: { width: "200%", height: SWEEP_TALL_PX },
    enter: { scale: 0, duration: NAVI_REST_S, easing: "linear" } },
  before: { flexGrow: 1 },
  swept: { flexGrow: 1, background: "$accent", opacity: SWEEP_OPACITY },
});

type RowProps<O, V> = { o: O; value: V; off: boolean; texts: number };

function ToggleRow({ o, value, off }: RowProps<ToggleOption, boolean>) {
  const label = t(`page.opt.${o.id}.l`), help = t(`page.opt.${o.id}.h`);
  return (
    <Field label={label}>
      <Checkbox labelled={false} focusKey={`opt:${o.id}`} label={label} help={help} value={value} disabled={off}
        onChange={(v) => setOpts({ [o.id]: v })} onReset={() => setOpts({ [o.id]: o.def })} />
    </Field>
  );
}

function ChoiceRow({ o, value, off, waiting, filling }: RowProps<ChoiceOption, number> &
  { waiting: boolean; filling: boolean }) {
  const label = t(`page.opt.${o.id}.l`), help = t(`page.opt.${o.id}.h`);
  const options = o.values.map((v) => t(`page.choices.${o.choices}.${v}`)), at = Math.max(0, o.values.indexOf(value));
  const pick = (i: number) => {
    setOpts({ [o.id]: o.values[i] });
    if (isNaviRow(o.id))
      naviPreview(o.id);
  };
  const choice = <Choice focusKey={`opt:${o.id}`} label={label} help={help} value={at} disabled={off || waiting}
    options={options} onChange={pick} onReset={() => setOpts({ [o.id]: o.def })} />;
  if (!isNaviRow(o.id))
    return <Field label={label}>{choice}</Field>;
  return (
    <Field style={naviRow.field}>
      {filling ? <NaviRestSweep /> : null}
      <Box style={naviRow.inside}>
        <Text style={naviRow.label} maxLines={1}>{label}</Text>
        <Box style={naviRow.control}>{choice}</Box>
      </Box>
    </Field>
  );
}

function NaviRestSweep() {
  return (
    <Box style={naviRow.sweep}>
      <Box style={naviRow.turning}>
        <Box style={naviRow.before} />
        <Box style={naviRow.swept} />
      </Box>
    </Box>
  );
}

function row(o: Option, off: boolean, texts: number) {
  return "choices" in o
    ? <ChoiceRow key={o.id} o={o} value={choiceOf(o.id)} off={off} texts={texts}
      waiting={isNaviRow(o.id) && naviResting()} filling={naviPreviewed() === o.id} />
    : <ToggleRow key={o.id} o={o} value={isOn(o.id)} off={off} texts={texts} />;
}

function OptionsPage({ sections, texts }: { optionsVersion: number; sections: number; texts: number }) {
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
      {row(HIDE_DONE, off, texts)}
      {row(THIS_AGE, off, texts)}
      {SECTIONS.slice(0, sections).map((s) => {
        const n = sectionOn(s.id);
        return (
          <Section key={s.id} id={`zelda-notes-${s.id}`} title={t(`page.section.${s.id}`)} shut
            value={t("page.sectionOn", { on: `${n.on}`, all: `${n.all}` })}>
            {s.options.map((o) => row(o, off, texts))}
          </Section>
        );
      })}
    </Column>
  );
}

let optionsVersion = 0, sectionsBuilt = 0, texts = textsVersion();
let page: Mounted | null = null;
const pageNow = () => <OptionsPage optionsVersion={optionsVersion} sections={sectionsBuilt} texts={texts} />;
const redraw = () => {
  optionsVersion++;
  page?.update(pageNow());
};
aloneInAFrame(() => {
  page = mount(pageNow(), { surface: "settings" });
});
for (let i = 0; i < SECTIONS.length; i += SECTIONS_A_FRAME)
  aloneInAFrame(() => {
    sectionsBuilt += SECTIONS_A_FRAME;
    page?.update(pageNow());
  });

export function followPageTexts() {
  const now = textsVersion();
  if (now === texts)
    return;
  texts = now;
  page?.update(pageNow());
}

onOpt(null, redraw);
onMaster(redraw);
onNaviRest(redraw);
