const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { withDangerousMod } = require("@expo/config-plugins");

const PATCH_RELATIVE_PATH = path.join("patches", "expo-media-control@1.0.12.patch");
const SERVICE_RELATIVE_PATH = path.join(
  "android",
  "src",
  "main",
  "java",
  "expo",
  "modules",
  "mediacontrol",
  "MediaPlaybackService.kt",
);
const PATCH_MARKERS = [
  'const val ACTION_FAVORITE = "expo.modules.mediacontrol.FAVORITE"',
  'addAction(ACTION_FAVORITE)',
  'addAction(ACTION_DISMISS)',
  'addCustomAction(ACTION_FAVORITE',
  'addCustomAction(ACTION_DISMISS',
  'metadata["oneTrackFavorite"]',
  'R.drawable.one_favorite_on',
  'R.drawable.one_favorite_off',
];
const PATCH_RESOURCE_RELATIVE_PATHS = [
  path.join("android", "src", "main", "res", "drawable", "one_favorite_on.xml"),
  path.join("android", "src", "main", "res", "drawable", "one_favorite_off.xml"),
];

module.exports = function withMediaControlNotificationActions(config) {
  return withDangerousMod(config, ["android", async (config) => {
    const projectRoot = config.modRequest.projectRoot;
    const packageRoot = path.join(projectRoot, "node_modules", "expo-media-control");
    const servicePath = path.join(packageRoot, SERVICE_RELATIVE_PATH);
    const patchPath = path.join(projectRoot, PATCH_RELATIVE_PATH);

    if (!fs.existsSync(servicePath)) {
      throw new Error(`expo-media-control Android service not found: ${servicePath}`);
    }
    const source = fs.readFileSync(servicePath, "utf8");
    const resourcesExist = PATCH_RESOURCE_RELATIVE_PATHS.every((relativePath) => fs.existsSync(path.join(packageRoot, relativePath)));
    if (!PATCH_MARKERS.every((marker) => source.includes(marker)) || !resourcesExist) {
      if (!fs.existsSync(patchPath)) {
        throw new Error(`Required media-control patch not found: ${patchPath}`);
      }

      const patch = fs.readFileSync(patchPath, "utf8");
      const result = spawnSync("patch", ["--batch", "--forward", "-p1", "-d", packageRoot], {
        input: patch,
        encoding: "utf8",
        cwd: projectRoot,
      });
      if (result.status !== 0) {
        throw new Error(
          `Could not apply expo-media-control patch during Android prebuild.\n${result.stdout || ""}\n${result.stderr || ""}`,
        );
      }
    }

    const patchedSource = fs.readFileSync(servicePath, "utf8");
    // A notificação deixa de ser "fixa" (ongoing) para o Android voltar a
    // desenhar o botão X; tocar no X só fecha o aviso e a música continua.
    const persistentNotificationSource = patchedSource
      .replace(".setOngoing(currentPlaybackState == PlaybackStateCompat.STATE_PLAYING)", ".setOngoing(false)")
      // Idempotente: se uma execução anterior deixou a notificação fixa, desfaz.
      .replace(".setOngoing(true)", ".setOngoing(false)")
      .replace(".setShowCancelButton(false)", ".setShowCancelButton(true)");
    if (persistentNotificationSource !== patchedSource) {
      fs.writeFileSync(servicePath, persistentNotificationSource, "utf8");
    }
    const verifiedSource = fs.readFileSync(servicePath, "utf8");
    const missingMarkers = PATCH_MARKERS.filter((marker) => !verifiedSource.includes(marker));
    // O X só aparece com a notificação dispensável (não-ongoing).
    if (!verifiedSource.includes(".setOngoing(false)") || !verifiedSource.includes(".setShowCancelButton(true)")) {
      missingMarkers.push(".setOngoing(false)", ".setShowCancelButton(true)");
    }
    const missingResources = PATCH_RESOURCE_RELATIVE_PATHS.filter((relativePath) => !fs.existsSync(path.join(packageRoot, relativePath)));
    if (missingMarkers.length > 0 || missingResources.length > 0) {
      throw new Error(`expo-media-control patch completed without required action markers/resources: ${[...missingMarkers, ...missingResources].join(", ")}`);
    }
    return config;
  }]);
};
