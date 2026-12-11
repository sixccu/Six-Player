const fs = require("node:fs");
const path = require("node:path");

const manifestPath = path.join(process.cwd(), "android", "app", "src", "main", "AndroidManifest.xml");
if (!fs.existsSync(manifestPath)) {
  throw new Error(`Android manifest not found: ${manifestPath}`);
}
const xml = fs.readFileSync(manifestPath, "utf8");
const attribute = (tag, name) => tag.match(new RegExp(`(?:^|\\s)${name.replace(":", "\\:")}="([^"]*)"`))?.[1];
const application = xml.match(/<application\b[^>]*>/s)?.[0];
const activities = [...xml.matchAll(/<activity\b[^>]*>/gs)].map((match) => match[0]);
const mainActivity = activities.find((tag) => attribute(tag, "android:name")?.endsWith("MainActivity"));
if (!application || !mainActivity) throw new Error("Android application or MainActivity tag is missing.");
if (attribute(application, "android:resizeableActivity") !== "true" || attribute(mainActivity, "android:resizeableActivity") !== "true") {
  throw new Error("Android application and MainActivity must both remain resizable.");
}
// O retrato é travado em tempo de execução (expo-screen-orientation). Deixar
// a orientação fixa no manifesto fazia o Android letterboxar o app quando a
// densidade/tamanho de exibição mudava.
const orientation = attribute(mainActivity, "android:screenOrientation");
if (orientation !== undefined && orientation !== "unspecified" && orientation !== "portrait") {
  throw new Error(`Unexpected MainActivity orientation: ${orientation}`);
}
const layoutSource = fs.readFileSync(path.join(process.cwd(), "app", "_layout.tsx"), "utf8");
if (!layoutSource.includes("ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)")) {
  throw new Error("app/_layout.tsx must lock the orientation to portrait at runtime.");
}
const permissionTags = [...xml.matchAll(/<uses-permission(?:-sdk-\d+)?\b[^>]*\/?>(?:\s*)/gs)].map((match) => match[0]);
const hasAudioPermission = permissionTags.some((tag) =>
  attribute(tag, "android:name") === "android.permission.RECORD_AUDIO" && attribute(tag, "tools:node") !== "remove",
);
const blocksAudioPermission = permissionTags.some((tag) =>
  attribute(tag, "android:name") === "android.permission.RECORD_AUDIO" && attribute(tag, "tools:node") === "remove",
);
if (hasAudioPermission || !blocksAudioPermission) {
  throw new Error("RECORD_AUDIO must be removed: the active player/background do not use audio sampling.");
}
const requiredPermissions = [
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
  "android.permission.WAKE_LOCK",
  "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
];
for (const permission of requiredPermissions) {
  if (!permissionTags.some((tag) => attribute(tag, "android:name") === permission)) {
    throw new Error(`Missing background playback permission: ${permission}`);
  }
}
console.log("Android manifest verified: resizable Activity, runtime portrait lock, background playback permissions, RECORD_AUDIO removed.");
