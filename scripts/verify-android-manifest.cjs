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
// A Activity não deve fixar retrato: o app possui layout responsivo para
// retrato e paisagem. O valor "unspecified" é o esperado quando Expo usa
// orientation: "default".
const orientation = attribute(mainActivity, "android:screenOrientation");
if (orientation && !["unspecified", "fullSensor", "sensor"].includes(orientation)) {
  throw new Error(`MainActivity must allow portrait and landscape, got: ${orientation}`);
}
const layoutSource = fs.readFileSync(path.join(process.cwd(), "app", "_layout.tsx"), "utf8");
if (layoutSource.includes("OrientationLock.PORTRAIT_UP")) {
  throw new Error("app/_layout.tsx must not lock the main Activity to PORTRAIT_UP.");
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

// O serviço Media3 vem do manifesto da biblioteca modules/six-media3 e entra
// no manifesto final pela fusão do Gradle. Sem ele não existe reprodução com a
// tela bloqueada nem controles na notificação/tela de bloqueio.
const moduleManifestPath = path.join(process.cwd(), "modules", "six-media3", "android", "src", "main", "AndroidManifest.xml");
if (!fs.existsSync(moduleManifestPath)) {
  throw new Error(`Media3 module manifest not found: ${moduleManifestPath}`);
}
const moduleXml = fs.readFileSync(moduleManifestPath, "utf8");
const serviceTag = moduleXml.match(/<service\b[^>]*>/s)?.[0];
if (!serviceTag) throw new Error("The Media3 module must declare its playback service.");
if (attribute(serviceTag, "android:name") !== "expo.modules.sixmedia3.SixPlaybackService") {
  throw new Error(`Unexpected Media3 service name: ${attribute(serviceTag, "android:name")}`);
}
if (attribute(serviceTag, "android:foregroundServiceType") !== "mediaPlayback") {
  throw new Error("The Media3 service must run as a mediaPlayback foreground service.");
}
if (!moduleXml.includes("androidx.media3.session.MediaSessionService")) {
  throw new Error("The Media3 service must declare the MediaSessionService intent filter.");
}

console.log("Android manifest verified: resizable portrait/landscape Activity, Media3 playback service, background permissions, RECORD_AUDIO removed.");
