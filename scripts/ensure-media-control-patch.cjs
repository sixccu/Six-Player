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
  '"playPause", "previousTrack", "nextTrack"',
];
const missing = requiredMarkers.filter((marker) => !source.includes(marker));
const availableActionsBlock =
  source.match(/getAvailableActions[\s\S]{0,10000}/)?.[0] ?? "";
const hasValidActionFallback =
  availableActionsBlock.includes("PlaybackStateCompat.ACTION_REWIND") &&
  !/PlaybackStateCompat\.ACTION_REWIND[\s\S]{0,120}\bor\s*\)/.test(availableActionsBlock);
const hasCompleteActionWhitelist =
  /setOf\([\s\S]*"playPause"[\s\S]*"previousTrack"[\s\S]*"nextTrack"[\s\S]*"shuffle"[\s\S]*"stop"/.test(source);
if (!hasValidActionFallback) missing.push("valid getAvailableActions fallback");
if (!hasCompleteActionWhitelist) missing.push("complete notification action whitelist");
if (missing.length > 0) {
  throw new Error(`expo-media-control native patch incomplete; missing: ${missing.join(", ")}`);
}

console.log("expo-media-control native patch verified:", requiredMarkers.join(", "));
