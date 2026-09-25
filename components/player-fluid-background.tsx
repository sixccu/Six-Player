import { memo, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions, View, type ImageSourcePropType } from "react-native";
import { FluidColorField } from "@/components/fluid-color-field";

type PlayerFluidBackgroundProps = {
  palette: string[];
  baseColor: string;
  coverImage?: ImageSourcePropType;
  isPlaying?: boolean;
};

const OVERSCAN_X = 32;
const OVERSCAN_Y = 48;
const PALETTE_TRANSITION_DURATION = 1600;
type FluidLayer = { key: string; palette: string[]; baseColor: string };

function paletteKey(palette: string[], baseColor: string) {
  return `${baseColor}|${palette.join(",")}`;
}

/**
 * Apple-like expanded-player backdrop. The artwork is the visual source of
 * truth: it is enlarged past every edge, heavily blurred and moved by a very
 * slow breathing transform. A deliberately faint irregular field sits over it
 * to keep the colour mixture alive without exposing blobs, circles or shapes.
 */
function PlayerFluidBackgroundImpl({ palette, baseColor, coverImage, isPlaying = true }: PlayerFluidBackgroundProps) {
  const { width, height } = useWindowDimensions();
  const transition = useRef(new Animated.Value(1)).current;
  const artworkMotion = useRef(new Animated.Value(0)).current;
  const currentRef = useRef<FluidLayer>({ key: paletteKey(palette, baseColor), palette, baseColor });
  const [previousLayer, setPreviousLayer] = useState<FluidLayer | null>(null);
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
    const nextKey = paletteKey(palette, baseColor);
    const current = currentRef.current;
    if (current.key === nextKey) return;
    currentRef.current = { key: nextKey, palette, baseColor };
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
      duration: PALETTE_TRANSITION_DURATION,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setPreviousLayer(null);
    });
  }, [baseColor, palette, reduceMotion, transition]);

  useEffect(() => {
    if (reduceMotion) {
      artworkMotion.setValue(0.5);
      return undefined;
    }
    const duration = isPlaying ? 26000 : 36000;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(artworkMotion, { toValue: 1, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(artworkMotion, { toValue: 0, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [artworkMotion, isPlaying, reduceMotion]);

  const previousOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  // Keep the organic motion, but cap SVG work at three masses. The cover wash
  // does the broad colour mixing seen in Apple Music without stacking two full
  // high-quality SVG fields during a track change.
  const quality = "low" as const;
  const artworkScale = artworkMotion.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1.09] });
  const artworkTranslateX = artworkMotion.interpolate({ inputRange: [0, 1], outputRange: [-12, 10] });
  const artworkTranslateY = artworkMotion.interpolate({ inputRange: [0, 1], outputRange: [8, -12] });
  const fieldStyle = { x: -OVERSCAN_X, y: -OVERSCAN_Y, width: width + OVERSCAN_X * 2, height: height + OVERSCAN_Y * 2 };

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: baseColor }]} />
      {coverImage ? (
        <Animated.Image
          source={coverImage}
          resizeMode="cover"
          blurRadius={34}
          fadeDuration={500}
          style={[styles.coverWash, { width: width + 320, height: height + 320, left: -160, top: -160, opacity: 0.5, transform: [{ translateX: artworkTranslateX }, { translateY: artworkTranslateY }, { scale: artworkScale }] }]}
        />
      ) : null}
      {previousLayer ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: Animated.multiply(previousOpacity, 0.25) }]}>
          <FluidColorField {...fieldStyle} palette={previousLayer.palette} baseColor={previousLayer.baseColor} layerId="fluid-previous" reduceMotion={reduceMotion} isPlaying={isPlaying} quality="low" />
        </Animated.View>
      ) : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: Animated.multiply(transition, 0.72) }]}>
        <FluidColorField {...fieldStyle} palette={palette} baseColor={baseColor} layerId="fluid-active" reduceMotion={reduceMotion} isPlaying={isPlaying} quality={quality} />
      </Animated.View>
    </View>
  );
}

export const PlayerFluidBackground = memo(PlayerFluidBackgroundImpl);
export type { PlayerFluidBackgroundProps };

const styles = StyleSheet.create({
  coverWash: { position: "absolute" },
});
