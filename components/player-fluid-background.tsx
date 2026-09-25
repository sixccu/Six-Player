import { memo, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type ImageSourcePropType,
} from "react-native";
import { FluidColorField } from "@/components/fluid-color-field";

type ArtworkLayer = {
  key: string;
  palette: string[];
  baseColor: string;
  coverImage?: ImageSourcePropType;
};

export type PlayerFluidBackgroundProps = {
  palette: string[];
  baseColor: string;
  coverImage?: ImageSourcePropType;
  isPlaying?: boolean;
};

const OVERSCAN_X = 40;
const OVERSCAN_Y = 60;
const COVER_BLUR_RADIUS = 100;
const TRANSITION_DURATION = 1500;
const useGpuCoverBlur = Platform.OS === "android" && Number(Platform.Version) >= 31;

function imageSourceKey(source?: ImageSourcePropType) {
  if (source === undefined) return "no-cover";
  if (typeof source === "number") return `asset:${source}`;
  try {
    return JSON.stringify(source);
  } catch {
    return String(source);
  }
}

function layerKey(palette: string[], baseColor: string, coverImage?: ImageSourcePropType) {
  return `${baseColor}|${palette.join(",")}|${imageSourceKey(coverImage)}`;
}

/**
 * Full-screen blurred cover with four overlapping, continuously moving, organically
 * warped colours. The image remains one continuous surface with no clipped circles
 * or separate geometric shapes.
 */
function PlayerFluidBackgroundImpl({ palette, baseColor, coverImage, isPlaying = true }: PlayerFluidBackgroundProps) {
  const { width, height } = useWindowDimensions();
  const transition = useRef(new Animated.Value(1)).current;
  const currentRef = useRef<ArtworkLayer>({ key: layerKey(palette, baseColor, coverImage), palette, baseColor, coverImage });
  const [previousLayer, setPreviousLayer] = useState<ArtworkLayer | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (mounted) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const nextKey = layerKey(palette, baseColor, coverImage);
    const current = currentRef.current;
    if (current.key === nextKey) return;
    currentRef.current = { key: nextKey, palette, baseColor, coverImage };
    setPreviousLayer(current);
    transition.stopAnimation();
    if (reduceMotion) {
      transition.setValue(1);
      setPreviousLayer(null);
      return;
    }
    transition.setValue(0);
    Animated.timing(transition, {
      toValue: 1,
      duration: TRANSITION_DURATION,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setPreviousLayer(null);
    });
  }, [baseColor, coverImage, palette, reduceMotion, transition]);

  const previousOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const fieldBounds = {
    x: -OVERSCAN_X,
    y: -OVERSCAN_Y,
    width: width + OVERSCAN_X * 2,
    height: height + OVERSCAN_Y * 2,
  };

  const renderLayer = (layer: ArtworkLayer, layerId: string) => (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: layer.baseColor }]} />
      {layer.coverImage ? (
        <View pointerEvents="none" style={[styles.coverWash, useGpuCoverBlur && styles.gpuCoverBlur]}>
          <Image
            source={layer.coverImage}
            resizeMode="cover"
            resizeMethod="resize"
            blurRadius={useGpuCoverBlur ? 0 : COVER_BLUR_RADIUS}
            fadeDuration={0}
            style={StyleSheet.absoluteFill}
          />
        </View>
      ) : null}
      <FluidColorField
        {...fieldBounds}
        palette={layer.palette.slice(0, 4)}
        baseColor={layer.baseColor}
        layerId={layerId}
        reduceMotion={reduceMotion}
        isPlaying={isPlaying}
        quality="medium"
        baseOpacity={0.18}
      />
    </View>
  );

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.background]}>
      {previousLayer ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: previousOpacity }]}>
          {renderLayer(previousLayer, "fluid-previous")}
        </Animated.View>
      ) : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: transition }]}>
        {renderLayer({ key: "active", palette, baseColor, coverImage }, "fluid-active")}
      </Animated.View>
    </View>
  );
}

export const PlayerFluidBackground = memo(PlayerFluidBackgroundImpl);

const styles = StyleSheet.create({
  background: { overflow: "hidden" },
  coverWash: {
    ...StyleSheet.absoluteFillObject,
    left: -40,
    right: -40,
    top: -60,
    bottom: -60,
    transform: [{ scale: 1.16 }],
  },
  gpuCoverBlur: { filter: [{ blur: 32 }] },
});
