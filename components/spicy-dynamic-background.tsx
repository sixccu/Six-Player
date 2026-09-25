import { Platform, requireNativeComponent, UIManager } from "react-native";
import type { ViewProps } from "react-native";

type NativeProps = ViewProps & {
  coverUri?: string | null;
  isPlaying?: boolean;
  animationEnabled?: boolean;
};

const VIEW_NAME = "SpicyDynamicBackground";
const hasNativeView = Platform.OS === "android" && Boolean(UIManager.getViewManagerConfig(VIEW_NAME));
const NativeSpicyDynamicBackground = hasNativeView
  ? requireNativeComponent<NativeProps>(VIEW_NAME)
  : null;

/** Original Spicy Player background renderer hosted as a native Android view. */
export function SpicyDynamicBackground({
  coverUri,
  isPlaying,
  animationEnabled,
  ...viewProps
}: NativeProps) {
  if (!NativeSpicyDynamicBackground) return null;
  return (
    <NativeSpicyDynamicBackground
      {...viewProps}
      coverUri={coverUri ?? null}
      isPlaying={isPlaying ?? true}
      animationEnabled={animationEnabled ?? true}
      pointerEvents="none"
    />
  );
}
