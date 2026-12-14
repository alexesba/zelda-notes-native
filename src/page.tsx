import { t } from "longshot/i18n";
import { mount, type Mounted } from "longshot/ui";
import { Checkbox, Choice, Column, Field, Section } from "longshot/ui/kit";
import { aloneInAFrame } from "./frames.ts";
import { masterOn, onMaster } from "./master.ts";
import { previewNaviSay } from "./navi-voice.ts";
import { HIDE_DONE, PRESETS, SECTIONS, THIS_AGE, type ChoiceOption, type Option,
  type ToggleOption } from "./option-list.ts";
import { applyPreset, choiceOf, isOn, onOpt, presetNow, sectionOn, setOpts } from "./options.ts";

const SECTIONS_A_FRAME = 2;

function ToggleRow({ o, value, off }: { o: ToggleOption; value: boolean; off: boolean }) {
  const label = t(`page.opt.${o.id}.l`), help = t(`page.opt.${o.id}.h`);
  return (
    <Field label={label}>
      <Checkbox labelled={false} focusKey={`opt:${o.id}`} label={label} help={help} value={value} disabled={off}
        onChange={(v) => setOpts({ [o.id]: v })} onReset={() => setOpts({ [o.id]: o.def })} />
    </Field>
  );
}

function ChoiceRow({ o, value, off }: { o: ChoiceOption; value: number; off: boolean }) {
  const label = t(`page.opt.${o.id}.l`), help = t(`page.opt.${o.id}.h`);
  const pick = (i: number) => {
    setOpts({ [o.id]: o.values[i] });
    if (o.id === "navi_near" || o.id === "navi_arrive")
      previewNaviSay(o.id);
  };
  return (
    <Field label={label}>
      <Choice focusKey={`opt:${o.id}`} label={label} help={help} value={Math.max(0, o.values.indexOf(value))}
        disabled={off} options={o.values.map((v) => t(`page.choices.${o.choices}.${v}`))} onChange={pick}
        onReset={() => setOpts({ [o.id]: o.def })} />
    </Field>
  );
}

function row(o: Option, off: boolean) {
  return "choices" in o ? <ChoiceRow key={o.id} o={o} value={choiceOf(o.id)} off={off} />
    : <ToggleRow key={o.id} o={o} value={isOn(o.id)} off={off} />;
}

function OptionsPage({ sections }: { optionsVersion: number; sections: number }) {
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
      {row(HIDE_DONE, off)}
      {row(THIS_AGE, off)}
      {SECTIONS.slice(0, sections).map((s) => {
        const n = sectionOn(s.id);
        return (
          <Section key={s.id} id={`zelda-notes-${s.id}`} title={t(`page.section.${s.id}`)} shut
            value={t("page.sectionOn", { on: `${n.on}`, all: `${n.all}` })}>
            {s.options.map((o) => row(o, off))}
          </Section>
        );
      })}
    </Column>
  );
}

let optionsVersion = 0, sectionsBuilt = 0;
let page: Mounted | null = null;
const pageNow = () => <OptionsPage optionsVersion={optionsVersion} sections={sectionsBuilt} />;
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
onOpt(null, redraw);
onMaster(redraw);
