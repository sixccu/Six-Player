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

function SpicyCoverMotion({ source, width, height, isPlaying }: { source: ImageSourcePropType; width: number; height: number; isPlaying: boolean }) {
  const angles = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;
  useEffect(() => {
    // Match DynamicBackgroundRenderer.ROTATION_SPEED=0.25 rad/s and its four
    // coefficients (-0.25, +0.5, +1, -0.75). The AGSL path slows to 0.1x on pause.
    const baseDurations = [100_531, 50_265, 25_133, 33_510];
    const durations = baseDurations.map((duration) => isPlaying ? duration : duration * 10);
    const loops = angles.map((angle, index) => Animated.loop(Animated.timing(angle, {
      toValue: 1,
      duration: durations[index],
      easing: Easing.linear,
      useNativeDriver: true,
    })));
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [angles, isPlaying]);

  const axis = Math.max(width, height);
  const isXLarger = width > height;
  const centerSize = axis * (isXLarger ? 2 : 1.5);
  const rightSize = axis * (isXLarger ? 1.3 : 1);
  const circles = [
    { size: axis * 3, left: (width - axis * 3) / 2, top: (height - axis * 3) / 2, opacity: 1 },
    { size: centerSize, left: (width - centerSize) / 2, top: (height - centerSize) / 2, opacity: 0.75 },
    { size: axis * 1.5, left: -axis * 0.75, top: height - axis * 1.5, opacity: 0.5 },
    { size: rightSize, left: width - rightSize / 2, top: -rightSize / 2, opacity: 0.5 },
  ];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {circles.map((circle, index) => (
        <Animated.View
          key={index}
          style={{
            position: "absolute",
            left: circle.left,
            top: circle.top,
            width: circle.size,
            height: circle.size,
            borderRadius: circle.size / 2,
            overflow: "hidden",
            opacity: circle.opacity,
            transform: [{ rotate: angles[index].interpolate({ inputRange: [0, 1], outputRange: ["0deg", index === 0 || index === 3 ? "-360deg" : "360deg"] }) }],
          }}
        >
          <Image source={source} resizeMode="cover" blurRadius={24} fadeDuration={0} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ))}
    </View>
  );
}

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
 * Full-screen artwork wash and fluid palette, with the reference player's four
 * overlapping blurred artwork circles drifting independently behind the fluid field.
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
        <>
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
          <SpicyCoverMotion source={layer.coverImage} width={width} height={height} isPlaying={isPlaying} />
        </>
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
