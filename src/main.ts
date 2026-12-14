import { t } from "longshot/i18n";
import { updateCursor, stopCursor } from "./cursor.tsx";
import { everyFrameUntilError } from "./frames.ts";
import { info } from "./log.ts";
import { hideMapNavi, updateMapNavi } from "./map-navi.tsx";
import { clearMarkers, updateMarkers } from "./markers.ts";
import { hidePins, updatePins } from "./pin-follow.tsx";
import { startGameData } from "./gamedata/start.ts";
import { hideReading, showReading } from "./reading.tsx";
import "./page.tsx";

function readStringsWhileStarting() {
  t("map.grotto");
}

readStringsWhileStarting();
startGameData();
everyFrameUntilError("the map data line", showReading, hideReading);
everyFrameUntilError("the pins", updatePins, hidePins);
everyFrameUntilError("the map's markers", updateMarkers, clearMarkers);
everyFrameUntilError("the map's cursor", updateCursor, stopCursor);
everyFrameUntilError("Navi on the maps", updateMapNavi, hideMapNavi);
info("started");
