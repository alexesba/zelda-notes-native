import type { MapKind } from "longshot";
import { t } from "longshot/i18n";
import { global } from "longshot/storage";
import { every } from "longshot/time";
import { Box, mount, Scroll, styles, Text, useEffect, useRef, useState, Window, type StyleRef,
  type UiNode } from "longshot/ui";
import { Badge, Button, Checkbox, Column, Grid, Row, Tabs } from "longshot/ui/kit";
import { dataLines, everyIcon, mapFacts, moreLines, MOST_ROWS, pinLines, pinsTable, refusalLines, report, saidLines,
  screenNow, tiles, type MapFacts, type Table, type Tile, type Tone } from "./debug-facts.ts";
import { aloneInAFrame } from "./frames.ts";
import { busyReading, readAgain } from "./gamedata/start.ts";
import { fitLogLine, info, orWarn } from "./log.ts";

const TITLE = "Zelda Notes Native", READ_EVERY_S = 0.25;
const TAB_KEY = "debug/tab", TABS = ["map", "data", "pins"] as const;
const WIDTH = 1500, HEIGHT = 820, PAD = 16, GAP = 12, NUMBER_W = 110;

const s = styles({
  page: { flexDirection: "column", size: { width: "100%", height: "100%" }, padding: PAD, gap: GAP,
    background: "$card", borderRadius: "$radius" },
  header: { flexDirection: "row", alignItems: "center", gap: GAP, flexShrink: 0 },
  tile: { flexDirection: "column", gap: 2, flexGrow: 1, flexBasis: 0, minSize: { width: 0 },
    padding: { left: 12, right: 12, top: 8, bottom: 8 }, border: 2, borderColor: "$border", borderRadius: "$radius" },
  actions: { flexDirection: "column", gap: 4, flexShrink: 0, size: { width: 300 } },
  fill: { flexGrow: 1, flexShrink: 1, flexBasis: 0, flexDirection: "column", minSize: { width: 0, height: 0 } },
  panel: { flexGrow: 1, size: { width: "100%" }, minSize: { height: 0 }, padding: { top: 8 } },
  small: { fontSize: "$text.small" },
  large: { fontSize: "$text.large" },
  bold: { fontWeight: "bold" },
  heading: { fontWeight: "bold", color: "$accent" },
  end: { textAlign: "end" },
  ink: { color: "$ink" },
  muted: { color: "$muted" },
  good: { color: "$good" },
  warn: { color: "$warn" },
  danger: { color: "$danger" },
});
const TONE: Record<Tone, StyleRef> = { ink: s.ink, good: s.good, warn: s.warn, danger: s.danger };

function Line({ style, children }: { style?: StyleRef; children: string }): UiNode {
  return <Text maxLines={1} style={style}>{children}</Text>;
}

const Muted = ({ lines }: { lines: readonly string[] }) =>
  <Column gap={4}>{lines.map((l, i) => <Text key={i} style={[s.small, s.muted]}>{l}</Text>)}</Column>;

function TileBox({ tile }: { tile: Tile }): UiNode {
  return (
    <Box style={s.tile}>
      <Line style={[s.small, s.muted]}>{tile.label}</Line>
      <Line style={[s.large, s.bold, TONE[tile.tone]]}>{tile.value}</Line>
      <Line style={[s.small, s.muted]}>{tile.sub}</Line>
    </Box>
  );
}

function TableGrid({ table, numbers }: { table: Table; numbers: number }): UiNode {
  const first = table.head.length - numbers;
  const tracks = table.head.map((_, i) => (i < first ? "1fr" : NUMBER_W));
  const align = (i: number) => (i < first ? undefined : s.end);
  return (
    <Column gap={6}>
      <Grid columns={tracks} gap={8}>
        {table.head.map((h, i) => <Line key={`h${i}`} style={[s.bold, align(i)]}>{h}</Line>)}
        {table.rows.flatMap((r, row) => r.map((c, i) => <Line key={`${row}:${i}`} style={align(i)}>{c}</Line>))}
      </Grid>
      {table.more ? <Muted lines={moreLines(table.more)} /> : null}
    </Column>
  );
}

function MapTab({ on, page, facts, refusals }: { on: MapKind; page: string; facts: MapFacts;
  refusals: readonly string[] }): UiNode {
  const [all, setAll] = useState(false);
  return (
    <Column gap={14}>
      <Line style={s.heading}>{facts.heading}</Line>
      {facts.refused ? <Badge tone="danger">{t("debug.map.refused")}</Badge> : null}
      <TableGrid table={facts.kinds} numbers={4} />
      <Line style={s.heading}>{t("debug.map.game")}</Line>
      {facts.game.length ? null : <Muted lines={[t("debug.map.gameNone")]} />}
      <Row gap={8} wrap>
        {facts.game.map((g) => <Badge key={g}>{g}</Badge>)}
        <Badge tone="accent">{facts.counters}</Badge>
      </Row>
      <Line style={s.heading}>{t("debug.map.refusals")}</Line>
      <Muted lines={refusals} />
      <Checkbox label={t("debug.map.every.l")} help={t("debug.map.every.h", { n: `${MOST_ROWS}` })} value={all}
        onChange={setAll} />
      {all ? <TableGrid table={everyIcon(on, page)} numbers={0} /> : null}
    </Column>
  );
}

function DataTab({ lines, busy }: { lines: readonly string[]; busy: boolean }): UiNode {
  return (
    <Column gap={14}>
      <Muted lines={lines} />
      <Row>
        <Button label={t("debug.data.again.l")} help={t("debug.data.again.h")} disabled={busy} onPress={readAgain}>
          <Line>{t("debug.data.again.l")}</Line>
        </Button>
      </Row>
    </Column>
  );
}

function PinsTab({ table, lines }: { table: Table; lines: readonly string[] }): UiNode {
  return (
    <Column gap={14}>
      <TableGrid table={table} numbers={2} />
      <Muted lines={lines} />
    </Column>
  );
}

function tabContent(tab: number): UiNode {
  if (TABS[tab] === "data")
    return <DataTab lines={dataLines()} busy={busyReading()} />;
  if (TABS[tab] === "pins")
    return <PinsTab table={pinsTable()} lines={pinLines()} />;
  const now = screenNow();
  return now
    ? <MapTab on={now.on} page={now.page} facts={mapFacts(now.on, now.page)} refusals={refusalLines(MOST_ROWS)} />
    : <Muted lines={[t("debug.map.none")]} />;
}

function savedTab(): number {
  const kept = orWarn("the debug page's last tab can't be read", () => global.get(TAB_KEY));
  return typeof kept === "number" && Number.isInteger(kept) && kept >= 0 && kept < TABS.length ? kept : 0;
}

function useRereadEvery(seconds: number) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const sub = every(seconds, () => setTick((n) => n + 1));
    return () => sub.off();
  }, []);
}

function useSaidOnChange(lines: readonly string[]) {
  const said = useRef<readonly string[]>([]);
  useEffect(() => {
    lines.forEach((line, i) => {
      if (line !== said.current[i])
        info(fitLogLine(`debug page: ${line}`));
    });
    said.current = lines;
  }, [lines.join("\n")]);
}

function DebugBody(): UiNode {
  useRereadEvery(READ_EVERY_S);
  const [tab, setTab] = useState(savedTab);
  const [reported, setReported] = useState(false);
  const header = tiles();
  useSaidOnChange(saidLines(header));
  const choose = (i: number) => {
    setTab(i);
    orWarn("the debug page's last tab can't be kept", () => global.set(TAB_KEY, i));
  };
  const writeReport = () => {
    for (const line of report())
      info(line);
    setReported(true);
  };
  return (
    <Box style={s.page}>
      <Box style={s.header}>
        {header.map((tile) => <TileBox key={tile.label} tile={tile} />)}
        <Box style={s.actions}>
          <Button label={t("debug.report.l")} help={t("debug.report.h")} onPress={writeReport}>
            <Line>{t("debug.report.l")}</Line>
          </Button>
          <Line style={[s.small, s.muted]}>{reported ? t("debug.report.done") : t("debug.elsewhere")}</Line>
          <Line style={[s.small, s.muted]}>{t("debug.script.counted")}</Line>
        </Box>
      </Box>
      <Tabs titles={TABS.map((name) => t(`debug.tabs.${name}`))} selected={tab} style={s.fill} onChange={choose}>
        {TABS.map((name, i) => (
          <Scroll key={name} style={s.panel}>{i === tab ? tabContent(i) : null}</Scroll>
        ))}
      </Tabs>
    </Box>
  );
}

function DebugPage(): UiNode {
  const [open, setOpen] = useState(false);
  return (
    <Window title={TITLE} popOut width={WIDTH} height={HEIGHT} onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}>
      {open ? <DebugBody /> : null}
    </Window>
  );
}

export function mountDebugPage() {
  aloneInAFrame(() => mount(<DebugPage />, { surface: "debug" }));
}
