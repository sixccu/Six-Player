import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, ImageSourcePropType, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";

type PlayerGradientBackgroundProps = {
  image: ImageSourcePropType;
  colors?: string[];
  isPlaying?: boolean;
};

type FluidLayerProps = {
  color: string;
  index: number;
  phase: Animated.Value;
  width: number;
  height: number;
  opacity: Animated.Value | Animated.AnimatedInterpolation<number>;
};

const FALLBACK_COLORS = ["#7b1fa2", "#ad1457", "#1565c0", "#00897b"];

function FluidLayer({ color, index, phase, width, height, opacity }: FluidLayerProps) {
  const layerWidth = Math.max(width * (0.92 + index * 0.08), 430);
  const layerHeight = Math.max(height * (0.44 + (index % 2) * 0.12), 360);
  const travel = width + layerWidth * 2.2;
  const initialX = width + layerWidth * (0.35 + index * 0.16);
  const x = phase.interpolate({
    inputRange: [0, 0.2, 0.44, 0.7, 1],
    outputRange: [initialX, initialX - travel * 0.22, initialX - travel * 0.54, initialX - travel * 0.79, initialX - travel],
  });
  const y = phase.interpolate({
    inputRange: [0, 0.2, 0.43, 0.68, 1],
    outputRange: [height * (0.08 + index * 0.2), height * (0.16 + index * 0.18), height * (0.03 + index * 0.24), height * (0.22 + index * 0.13), height * (0.1 + index * 0.2)],
  });
  const scaleX = phase.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [1, 1.1, 0.94, 1.08, 1] });
  const scaleY = phase.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [1, 0.9, 1.12, 0.96, 1] });
  const gradientId = `fluid-layer-${index}-${color.replace(/[^a-zA-Z0-9]/g, "")}`;

  return (
    <Animated.View pointerEvents="none" style={[styles.layer, { width: layerWidth, height: layerHeight, opacity, transform: [{ translateX: x }, { translateY: y }, { scaleX }, { scaleY }] }]}>
      <Svg width={layerWidth} height={layerHeight} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={gradientId} cx="50%" cy="50%" rx="55%" ry="65%">
            <Stop offset="0" stopColor={color} stopOpacity="0.9" />
            <Stop offset="0.38" stopColor={color} stopOpacity="0.68" />
            <Stop offset="0.7" stopColor={color} stopOpacity="0.28" />
            <Stop offset="0.9" stopColor={color} stopOpacity="0.07" />
            <Stop offset="1" stopColor={color} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50" cy="50" rx="50" ry="50" fill={`url(#${gradientId})`} />
      </Svg>
    </Animated.View>
  );
}

export function PlayerGradientBackground({ image: _image, colors = [], isPlaying = true }: PlayerGradientBackgroundProps) {
  const { width, height } = useWindowDimensions();
  const phase = useRef(new Animated.Value(0)).current;
  const transition = useRef(new Animated.Value(1)).current;
  const previousColorsRef = useRef(colors);
  const [previousColors, setPreviousColors] = useState(colors);
  const [reduceMotion, setReduceMotion] = useState(false);
  const palette = (colors.length ? colors : FALLBACK_COLORS).slice(0, 4);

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
    phase.stopAnimation();
    if (reduceMotion || !isPlaying) return;
    const animation = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration: 12500,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
      { resetBeforeIteration: true },
    );
    animation.start();
    return () => animation.stop();
  }, [isPlaying, phase, reduceMotion]);

  useEffect(() => {
    const nextColors = colors.length ? colors.slice(0, 4) : FALLBACK_COLORS;
    const previous = previousColorsRef.current;
    if (JSON.stringify(previous) === JSON.stringify(nextColors)) return;
    setPreviousColors(previous.length ? previous : FALLBACK_COLORS);
    previousColorsRef.current = nextColors;
    transition.stopAnimation();
    transition.setValue(0);
    Animated.timing(transition, {
      toValue: 1,
      duration: 1000,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [colors, transition]);

  const oldOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const activeOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={styles.background}>
        {previousColors.slice(0, 4).map((color, index) => <FluidLayer key={`old-${index}-${color}`} color={color} index={index} phase={phase} width={width} height={height} opacity={oldOpacity} />)}
        {palette.map((color, index) => <FluidLayer key={`active-${index}-${color}`} color={color} index={index} phase={phase} width={width} height={height} opacity={activeOpacity} />)}
      </View>
      <View pointerEvents="none" style={styles.readabilityOverlay} />
    </View>
  );
}

const styles = StyleSheet.create({
  background: { ...StyleSheet.absoluteFillObject, overflow: "hidden", backgroundColor: "#100b18" },
  layer: { position: "absolute", left: 0, top: 0 },
  readabilityOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.2)" },
});
