import { update } from "longshot/game";
import { t } from "longshot/i18n";
import { everyFrameUntilError } from "./frames.ts";
import { info, untilError } from "./log.ts";
import { hidePins, updatePins } from "./pin-follow.tsx";
import { switchPointerOff, updatePointer } from "./pointer.tsx";
import { clearMinimapPins, updateMinimapPins } from "./minimap.tsx";
import { applyDueLayers, giveLayersBack } from "./layers.ts";
import { stopIcons, syncIcons } from "./table.ts";
import { clearPlaceTable, syncPlaceTable } from "./place-fill.ts";
import { readScreensAfresh } from "./screens.ts";
import { startGameData } from "./gamedata/start.ts";
import { hideReading, showReading } from "./reading.tsx";
import "./page.tsx";

function readStringsWhileStarting() {
  t("map.grotto");
}

function syncMap() {
  syncIcons();
  syncPlaceTable();
}

function stopMap() {
  stopIcons();
  clearPlaceTable();
}

readStringsWhileStarting();
startGameData();
everyFrameUntilError("the map data line", showReading, hideReading);
everyFrameUntilError("the map screens", readScreensAfresh);
everyFrameUntilError("the pins", updatePins, hidePins);
everyFrameUntilError("the pointer", updatePointer, switchPointerOff);
everyFrameUntilError("the minimap's pins", updateMinimapPins, clearMinimapPins);
everyFrameUntilError("the game's map layers", applyDueLayers, giveLayersBack);
update.on(untilError("the map's icons", syncMap, stopMap));
info("started");
