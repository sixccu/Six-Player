import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, ImageSourcePropType, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";

type PlayerGradientBackgroundProps = {
  image: ImageSourcePropType;
  colors?: string[];
  isPlaying?: boolean;
};

type FluidBlobProps = {
  color: string;
  phase: Animated.Value;
  index: number;
  width: number;
  height: number;
  opacity: Animated.AnimatedInterpolation<number>;
};

function FluidBlob({ color, phase, index, width, height, opacity }: FluidBlobProps) {
  const size = Math.max(width * 0.92, height * 0.48, 430);
  const gradientId = `fluid-${index}-${color.replace(/[^a-zA-Z0-9]/g, "")}`;
  const startX = width + size * (0.35 + index * 0.18);
  const endX = -size * (1.05 + index * 0.12);
  const yCenter = height * (0.16 + (index % 4) * 0.24);
  const x = phase.interpolate({
    inputRange: [0, 0.22, 0.48, 0.74, 1],
    outputRange: [startX, startX * 0.48, width * 0.18 - index * 22, -width * 0.28 - index * 18, endX],
  });
  const y = phase.interpolate({
    inputRange: [0, 0.24, 0.5, 0.76, 1],
    outputRange: [yCenter + 26, yCenter - 34 - index * 7, yCenter + 22, yCenter - 24, yCenter + 18],
  });
  const scale = phase.interpolate({
    inputRange: [0, 0.3, 0.58, 0.82, 1],
    outputRange: [0.98 + index * 0.03, 1.08, 0.94 + index * 0.04, 1.1, 1.02],
  });
  const skewScaleX = phase.interpolate({
    inputRange: [0, 0.28, 0.56, 0.8, 1],
    outputRange: [1, 1.12, 0.92, 1.08, 1],
  });
  const skewScaleY = phase.interpolate({
    inputRange: [0, 0.28, 0.56, 0.8, 1],
    outputRange: [1, 0.9, 1.14, 0.94, 1],
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.blob, { width: size, height: size, opacity, transform: [{ translateX: x }, { translateY: y }, { scale }, { scaleX: skewScaleX }, { scaleY: skewScaleY }] }]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={gradientId} cx="50%" cy="50%" rx="52%" ry="52%">
            <Stop offset="0" stopColor={color} stopOpacity="0.92" />
            <Stop offset="0.46" stopColor={color} stopOpacity="0.62" />
            <Stop offset="0.78" stopColor={color} stopOpacity="0.22" />
            <Stop offset="1" stopColor={color} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="50" cy="50" r="50" fill={`url(#${gradientId})`} />
      </Svg>
    </Animated.View>
  );
}

export function PlayerGradientBackground({ image: _image, colors = ["#7b1fa2", "#4a148c", "#ad1457", "#1a237e"], isPlaying = true }: PlayerGradientBackgroundProps) {
  const { width, height } = useWindowDimensions();
  const phase = useRef(new Animated.Value(0)).current;
  const transition = useRef(new Animated.Value(1)).current;
  const previousColorsRef = useRef(colors);
  const [previousColors, setPreviousColors] = useState(colors);
  const [reduceMotion, setReduceMotion] = useState(false);
  const palette = (colors.length ? colors : ["#7b1fa2", "#4a148c", "#ad1457", "#1a237e"]).slice(0, 4);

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
    if (reduceMotion || !isPlaying) return;
    const animation = Animated.loop(
      Animated.timing(phase, {
        toValue: 1,
        duration: 10500,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
      { resetBeforeIteration: false },
    );
    animation.start();
    return () => animation.stop();
  }, [isPlaying, phase, reduceMotion]);

  useEffect(() => {
    const nextColors = colors.slice(0, 4);
    const previous = previousColorsRef.current;
    if (JSON.stringify(previous) === JSON.stringify(nextColors)) return;
    setPreviousColors(previous);
    previousColorsRef.current = nextColors;
    transition.stopAnimation();
    transition.setValue(0);
    Animated.timing(transition, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
  }, [colors, transition]);

  const oldOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const activeOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={styles.layers}>
        {previousColors.slice(0, 4).map((color, index) => <FluidBlob key={`old-${index}-${color}`} color={color} phase={phase} index={index} width={width} height={height} opacity={oldOpacity} />)}
        {palette.map((color, index) => <FluidBlob key={`active-${index}-${color}`} color={color} phase={phase} index={index} width={width} height={height} opacity={activeOpacity} />)}
      </View>
      <View pointerEvents="none" style={styles.readabilityOverlay} />
    </View>
  );
}

const styles = StyleSheet.create({
  layers: { ...StyleSheet.absoluteFillObject, overflow: "hidden", backgroundColor: "#120b1d" },
  blob: { position: "absolute", left: 0, top: 0 },
  readabilityOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.23)" },
});
