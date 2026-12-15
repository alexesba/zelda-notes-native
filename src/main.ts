import { t } from "longshot/i18n";
import { updateCursor, stopCursor } from "./cursor.tsx";
import { mountDebugPage } from "./debug-page.tsx";
import { everyFrameIn, everyFrameUntilError } from "./frames.ts";
import { info } from "./log.ts";
import { hideMapNavi, updateMapNavi } from "./map-navi.tsx";
import { markersGuard, updateMarkers } from "./markers.ts";
import { hidePins, updatePins } from "./pin-follow.tsx";
import { startGameData } from "./gamedata/start.ts";
import { hideReading, showReading } from "./reading.tsx";
import { followPageLanguage } from "./page.tsx";

function readStringsWhileStarting() {
  t("map.grotto");
}

readStringsWhileStarting();
startGameData();
mountDebugPage();
everyFrameUntilError("the map data line", showReading, hideReading);
everyFrameUntilError("the pins", updatePins, hidePins);
everyFrameIn(markersGuard, updateMarkers);
everyFrameUntilError("the map's cursor", updateCursor, stopCursor);
everyFrameUntilError("Navi on the maps", updateMapNavi, hideMapNavi);
everyFrameUntilError("the settings page's language", followPageLanguage, () => {});
info("started");
