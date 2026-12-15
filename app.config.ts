// Load environment variables with proper priority (system > .env)
import "./scripts/load-env.js";
import type { ExpoConfig } from "expo/config";

// Bundle ID format: space.manus.<project_name_dots>.<timestamp>
// e.g., "my-app" created at 2024-01-15 10:30:45 -> "space.manus.my.app.t20240115103045"
// Bundle ID can only contain letters, numbers, and dots
// Android requires each dot-separated segment to start with a letter
const rawBundleId = "com.app.onemusicplayer";
const bundleId =
  rawBundleId
    .replace(/[-_]/g, ".") // Replace hyphens/underscores with dots
    .replace(/[^a-zA-Z0-9.]/g, "") // Remove invalid chars
    .replace(/\.+/g, ".") // Collapse consecutive dots
    .replace(/^\.+|\.+$/g, "") // Trim leading/trailing dots
    .toLowerCase()
    .split(".")
    .map((segment) => {
      // Android requires each segment to start with a letter
      // Prefix with 'x' if segment starts with a digit
      return /^[a-zA-Z]/.test(segment) ? segment : "x" + segment;
    })
    .join(".") || "space.manus.app";
// Extract timestamp from bundle ID and prefix with "manus" for deep link scheme
// e.g., "space.manus.my.app.t20240115103045" -> "manus20240115103045"
const timestamp = bundleId.split(".").pop()?.replace(/^t/, "") ?? "";
const schemeFromBundleId = `manus${timestamp}`;

const env = {
  // App branding - update these values directly (do not use env vars)
  appName: "Six Player",
  appSlug: "one-music-player",
  // S3 URL of the app logo - set this to the URL returned by generate_image when creating custom logo
  // Leave empty to use the default icon from assets/images/icon.png
  logoUrl: "",
  scheme: schemeFromBundleId,
  iosBundleId: bundleId,
  androidPackage: bundleId,
};

const config: ExpoConfig = {
  name: env.appName,
  slug: env.appSlug,
  owner: "onexxem",
  version: "1.2.4",
  // Cada release precisa de um versionCode maior para o Android aceitar a atualização.
  // A Activity é totalmente redimensionável e a orientação é liberada em tempo
  // de execução (expo-screen-orientation), então o app segue a rotação
  // automática do aparelho. Fixar retrato/paisagem no manifesto fazia o
  // Android letterboxar o app ("metade da tela cinza") quando a densidade mudava.
  orientation: "default",
  icon: "./assets/images/icon.png",
  scheme: env.scheme,
  // Fundo escuro em toda a janela: qualquer área não coberta pela UI fica
  // preta em vez de cinza.
  userInterfaceStyle: "dark",
  backgroundColor: "#000000",
  newArchEnabled: true,
  ios: {
    supportsTablet: true,
    requireFullScreen: true,
    bundleIdentifier: env.iosBundleId,
    "infoPlist": {
        "ITSAppUsesNonExemptEncryption": false,
        "UISupportedInterfaceOrientations": [
          "UIInterfaceOrientationPortrait",
          "UIInterfaceOrientationLandscapeLeft",
          "UIInterfaceOrientationLandscapeRight"
        ],
        "UISupportedInterfaceOrientations~ipad": [
          "UIInterfaceOrientationPortrait",
          "UIInterfaceOrientationPortraitUpsideDown",
          "UIInterfaceOrientationLandscapeLeft",
          "UIInterfaceOrientationLandscapeRight"
        ]
      }
  },
  android: {
    versionCode: 18,
    adaptiveIcon: {
      backgroundColor: "#000000",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android_icon_monochrome.png",
    },
    edgeToEdgeEnabled: true,
    softwareKeyboardLayoutMode: "resize",
    predictiveBackGestureEnabled: false,
    package: env.androidPackage,
    blockedPermissions: ["android.permission.RECORD_AUDIO"],
    permissions: [
      "POST_NOTIFICATIONS",
      // Reprodução em segundo plano: serviço de mídia em primeiro plano,
      // wake lock e a permissão que mostra o diálogo "permitir execução
      // contínua em segundo plano" para o usuário.
      "FOREGROUND_SERVICE",
      "FOREGROUND_SERVICE_MEDIA_PLAYBACK",
      "WAKE_LOCK",
      "MODIFY_AUDIO_SETTINGS",
      "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
    ],
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true,
        data: [
          {
            scheme: env.scheme,
            host: "*",
          },
        ],
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
  },
  web: {
    bundler: "metro",
    output: "static",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "./plugins/with-six-native.cjs",
    "./plugins/with-android-resizable-activity.cjs",
    "expo-router",
    "expo-screen-orientation",
    [
      "expo-image-picker",
      {
        photosPermission: "Permitir que o Six Player use a imagem que você escolher como wallpaper.",
        cameraPermission: false,
        microphonePermission: false,
      },
    ],
    "expo-asset",
    "expo-font",
    "expo-web-browser",
    [
      "expo-navigation-bar",
      {
        backgroundColor: "#00000000",
        barStyle: "light",
        visibility: "visible",
        behavior: "inset-touch",
        position: "absolute",
      },
    ],
    [
      "expo-media-library",
      {
        granularPermissions: ["audio"]
      },
    ],
    [
      "expo-splash-screen",
      {
        image: "./assets/images/transparent-splash.png",
        imageWidth: 1,
        resizeMode: "contain",
        backgroundColor: "#000000",
        dark: {
          backgroundColor: "#000000",
        },
      },
    ],
    [
      "expo-build-properties",
      {
        android: {
          buildArchs: ["arm64-v8a"],
          minSdkVersion: 24,
          kotlinVersion: "2.2.20",
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
        },
      },
    ],
  ],
  extra: {
    eas: {
      projectId: "a9ab777a-a56c-4283-b391-5b7759d468c7",
    },
  },
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
};

export default config;
