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
const portraitOnlyOrientations = new Set(["portrait", "sensorPortrait", "reversePortrait", "userPortrait"]);
if (portraitOnlyOrientations.has(attribute(mainActivity, "android:screenOrientation"))) {
  throw new Error("MainActivity must allow landscape orientation.");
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
console.log("Android manifest verified: rotation enabled, resizable Activity, RECORD_AUDIO removed.");
