# Spicy Player background renderer — port notice

The files in this directory adapt the Android background renderer from the user-provided `Spicy-Player-main` project. The source tree and the copy produced by `plugins/with-one-audio-metadata.cjs` retain the app's existing AGPL-3.0-only licensing; the repository's `LICENSE` supplies the complete license text.

## Ported files

| Source component from Spicy Player | Ported file | Use in this app |
| --- | --- | --- |
| `lyrics/spicy/canvas/kawarp/KawarpBackground.kt` | `KawarpBackground.kt` | Original fused AGSL Kawarp shader, album texture cross-fade, and drawing on Android Canvas (Android 13/API 33+). Compose wrappers were removed. |
| `lyrics/spicy/canvas/kawarp/KawarpEngine.kt` | `KawarpEngine.kt` | Animation clock, speed smoothing, and transition state. |
| `lyrics/spicy/canvas/kawarp/KawarpBlurCore.kt` | `KawarpBlurCore.kt` | Original CPU downsample/tint/Kawase texture preparation. |
| `lyrics/spicy/canvas/DynamicBackgroundRenderer.kt` | `DynamicBackgroundRenderer.kt` | Original rotating-circle/StackBlur fallback for Android 7–12/API 24–32. Texture preparation is split from installation so heavy work runs off the UI thread. |
| `lyrics/spicy/canvas/StackBlur.kt` | `StackBlur.kt` | Blur helper required by the pre-AGSL fallback. |
| New Android view adapter | `SpicyDynamicBackgroundView.kt` | Resolves the active track cover, prepares textures on a worker, renders only while attached/visible, and releases bitmaps when dropped. |
| New React Native bridge | `SpicyDynamicBackgroundManager.kt` | Exposes the background view as the `SpicyDynamicBackground` component used behind the existing player. |

The Spicy Compose wrapper (`SpicyDynamicBackground.kt`) was not copied because its Compose/Coil/Song-model loader is replaced by the React Native bridge and the app's existing cover URI. The Compose Canvas lifecycle wrapper (`DynamicBackgroundView.kt`) was not copied; its visibility gating and disposal behavior are implemented by `SpicyDynamicBackgroundView.kt`, which calls the same fallback renderer. No new Gradle/Maven dependency is required: the port uses Android Canvas/AGSL and React Native/Expo APIs already present in the app, plus AndroidX annotation already used by the project.
