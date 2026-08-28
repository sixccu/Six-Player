const path = require("path");
const { patchMediaControlService } = require("../plugins/with-one-audio-metadata.js");

const projectRoot = path.resolve(__dirname, "..");
const servicePath = path.join(
  projectRoot,
  "node_modules/expo-media-control/android/src/main/java/expo/modules/mediacontrol/MediaPlaybackService.kt",
);

patchMediaControlService(projectRoot);

const fs = require("fs");
if (!fs.existsSync(servicePath)) {
  throw new Error(`expo-media-control service not found: ${servicePath}`);
}

const source = fs.readFileSync(servicePath, "utf8");
const requiredMarkers = [
  "ACTION_SHUFFLE",
  "createPendingIntent(ACTION_SHUFFLE)",
  "ic_menu_close_clear_cancel",
  "Fechar",
  "PlaybackStateCompat.ACTION_REWIND\n    )",
  '"playPause", "previousTrack", "nextTrack", "shuffle", "stop"',
];
const missing = requiredMarkers.filter((marker) => !source.includes(marker));
if (missing.length > 0) {
  throw new Error(`expo-media-control native patch incomplete; missing: ${missing.join(", ")}`);
}

console.log("expo-media-control native patch verified:", requiredMarkers.join(", "));
