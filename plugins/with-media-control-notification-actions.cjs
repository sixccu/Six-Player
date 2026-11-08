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
    if (PATCH_MARKERS.every((marker) => source.includes(marker))) return config;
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

    const patchedSource = fs.readFileSync(servicePath, "utf8");
    const missingMarkers = PATCH_MARKERS.filter((marker) => !patchedSource.includes(marker));
    if (missingMarkers.length > 0) {
      throw new Error(`expo-media-control patch completed without required action markers: ${missingMarkers.join(", ")}`);
    }
    return config;
  }]);
};
