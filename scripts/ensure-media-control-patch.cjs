const path = require("path");
const { patchMediaControlService } = require("../plugins/with-one-audio-metadata.cjs");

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
  "ic_menu_close_clear_cancel",
  "Fechar",
  'ACTION_FAVORITE -> sendEventToModule("favorite", null)',
  "ACTION_DISMISS -> dismissNotificationKeepPlayback()",
  "onCustomAction(action: String, extras: Bundle?)",
  "addCustomAction(ACTION_FAVORITE",
  "addAction(ACTION_FAVORITE)",
  "addAction(ACTION_DISMISS)",
  'metadata["oneTrackId"]',
  'metadata["oneTrackFavorite"]',
  "currentTrackIsFavorite",
  "favoriteStateChanged",
  "R.drawable.one_favorite_on",
  "R.drawable.one_favorite_off",
  "incomingTrackId != dismissedTrackId",
  "dismissedTrackId = mediaMetadata?.getString",
  "if (notificationDismissed) return",
  '"playPause", "previousTrack", "nextTrack"',
  "metadataGeneration",
  "notificationGeneration",
  "return@withContext",
];
const missing = requiredMarkers.filter((marker) => !source.includes(marker));
const requiredResources = [
  path.join(projectRoot, "node_modules/expo-media-control/android/src/main/res/drawable/one_favorite_on.xml"),
  path.join(projectRoot, "node_modules/expo-media-control/android/src/main/res/drawable/one_favorite_off.xml"),
];
for (const resourcePath of requiredResources) {
  if (!fs.existsSync(resourcePath)) missing.push(path.relative(projectRoot, resourcePath));
}
const hasValidActionFallback =
  !/PlaybackStateCompat\.ACTION_REWIND\s+or\s*\)/.test(source);
const hasCompleteActionWhitelist =
  /setOf\([\s\S]*"playPause"[\s\S]*"previousTrack"[\s\S]*"nextTrack"[\s\S]*"stop"/.test(source) &&
  !source.includes('"shuffle"');
const hasBackgroundSafeLifecycle =
  source.includes("return START_STICKY") &&
  source.includes("onTaskRemoved(rootIntent: Intent?)") &&
  source.includes("sendEventToModule(\"stop\", null)") &&
  source.includes("STOP_FOREGROUND_REMOVE") &&
  !source.includes("START_NOT_STICKY");
if (!hasValidActionFallback) missing.push("valid getAvailableActions fallback");
if (!hasCompleteActionWhitelist) missing.push("complete notification action whitelist");
if (!hasBackgroundSafeLifecycle) missing.push("background-safe sticky service lifecycle");
if (missing.length > 0) {
  throw new Error(`expo-media-control native patch incomplete; missing: ${missing.join(", ")}`);
}

console.log("expo-media-control native patch verified without shuffle:", requiredMarkers.join(", "));
