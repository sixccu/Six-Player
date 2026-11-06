const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withAndroidResizableActivity(config) {
  return withAndroidManifest(config, (modConfig) => {
    const application = modConfig.modResults.manifest.application?.[0];
    if (!application) {
      throw new Error("Android manifest is missing the application element");
    }

    // Keep Android from treating the app as a fixed-size compatibility window
    // when display size, density, or multi-window bounds change.
    application.$["android:resizeableActivity"] = "true";
    const mainActivity = application.activity?.find(
      (activity) => activity.$["android:name"] === ".MainActivity",
    );
    if (mainActivity) {
      mainActivity.$["android:resizeableActivity"] = "true";
    }

    return modConfig;
  });
};
