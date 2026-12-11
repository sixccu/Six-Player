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
    // pnpm applies the versioned patch during dependency installation. Never
    // apply it again only because a resource is absent: its zero-context
    // hunks can land inside a receiver on a second application.
    const serviceIsPatched = PATCH_MARKERS.every((marker) => source.includes(marker));
    if (!serviceIsPatched) {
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

    // Install resources independently from the service patch. This keeps the
    // dangerous mod safe when pnpm has already applied the versioned patch.
    for (const relativePath of PATCH_RESOURCE_RELATIVE_PATHS) {
      const resourcePath = path.join(packageRoot, relativePath);
      if (!fs.existsSync(resourcePath)) {
        const fileName = path.basename(resourcePath);
        const sourcePath = path.join(projectRoot, "native", "android", fileName);
        if (!fs.existsSync(sourcePath)) {
          throw new Error(`Required media-control resource not found: ${sourcePath}`);
        }
        fs.mkdirSync(path.dirname(resourcePath), { recursive: true });
        fs.copyFileSync(sourcePath, resourcePath);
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
