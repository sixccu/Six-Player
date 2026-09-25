import { memo, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";
import { FluidColorField } from "@/components/fluid-color-field";

type PlayerFluidBackgroundProps = {
  palette: string[];
  baseColor: string;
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
 * The expanded-player backdrop is drawn entirely from the cover's extracted
 * palette. Slow, overlapping organic fields create the liquid colour motion;
 * album art itself is never rendered behind the player UI.
 */
function PlayerFluidBackgroundImpl({ palette, baseColor, isPlaying = true }: PlayerFluidBackgroundProps) {
  const { width, height } = useWindowDimensions();
  const transition = useRef(new Animated.Value(1)).current;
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

  const previousOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  // Keep the organic motion, but cap SVG work at three masses. Palette changes
  // briefly blend the previous and next fields to avoid a sudden colour jump.
  const quality = "low" as const;
  const fieldStyle = { x: -OVERSCAN_X, y: -OVERSCAN_Y, width: width + OVERSCAN_X * 2, height: height + OVERSCAN_Y * 2 };

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: baseColor }]} />
      {previousLayer ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: Animated.multiply(previousOpacity, 0.25) }]}>
          <FluidColorField {...fieldStyle} palette={previousLayer.palette} baseColor={previousLayer.baseColor} layerId="fluid-previous" reduceMotion={reduceMotion} isPlaying={isPlaying} quality="low" />
        </Animated.View>
      ) : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: Animated.multiply(transition, 0.42) }]}>
        <FluidColorField {...fieldStyle} palette={palette} baseColor={baseColor} layerId="fluid-active" reduceMotion={reduceMotion} isPlaying={isPlaying} quality={quality} />
      </Animated.View>
    </View>
  );
}

export const PlayerFluidBackground = memo(PlayerFluidBackgroundImpl);
export type { PlayerFluidBackgroundProps };
