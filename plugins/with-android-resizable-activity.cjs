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
      // Preserve o task ao voltar de outro app ou ao reaplicar a configuração
      // de densidade/tamanho da tela.
      mainActivity.$["android:alwaysRetainTaskState"] = "true";
      mainActivity.$["android:finishOnTaskLaunch"] = "false";
      // Sem isto o Android RECRIA o app inteiro quando a densidade/tamanho da
      // tela muda nas configurações — era isso que fazia o player "reiniciar".
      // Com estas flags a Activity recebe a mudança e o React Native só
      // recalcula o layout, adaptando os ícones na hora.
      const existing = (mainActivity.$["android:configChanges"] || "").split("|").filter(Boolean);
      const required = ["density", "screenSize", "smallestScreenSize", "screenLayout", "uiMode", "orientation", "keyboardHidden", "fontScale", "layoutDirection", "locale", "navigation", "keyboard"];
      mainActivity.$["android:configChanges"] = Array.from(new Set([...existing, ...required])).join("|");
    }

    return modConfig;
  });
};
