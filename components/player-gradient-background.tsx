import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";

type PlayerGradientBackgroundProps = {
  colors: string[];
};

type GradientLayerProps = {
  colors: string[];
  opacity: Animated.Value | Animated.AnimatedInterpolation<string | number> | number;
  drift: Animated.Value;
  reverse?: boolean;
};

function GradientLayer({ colors, opacity, drift, reverse = false }: GradientLayerProps) {
  const first = colors[0] ?? "#303030";
  const second = colors[1] ?? first;
  const third = colors[2] ?? first;
  const translateX = drift.interpolate({ inputRange: [0, 1], outputRange: reverse ? [64, -52] : [-52, 64] });
  const translateY = drift.interpolate({ inputRange: [0, 1], outputRange: reverse ? [-42, 58] : [58, -42] });
  const rotate = drift.interpolate({ inputRange: [0, 1], outputRange: reverse ? ["-5deg", "6deg"] : ["6deg", "-5deg"] });
  const scale = drift.interpolate({ inputRange: [0, 1], outputRange: [1.24, 1.34] });

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity, transform: [{ translateX }, { translateY }, { rotate }, { scale }] }]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="playerGradientA" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={first} stopOpacity="0.98" />
            <Stop offset="0.48" stopColor={second} stopOpacity="0.78" />
            <Stop offset="1" stopColor={third} stopOpacity="0.92" />
          </LinearGradient>
          <RadialGradient id="playerGlowA" cx="22%" cy="18%" rx="78%" ry="68%">
            <Stop offset="0" stopColor={first} stopOpacity="0.72" />
            <Stop offset="0.48" stopColor={second} stopOpacity="0.3" />
            <Stop offset="1" stopColor={third} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="playerGlowB" cx="84%" cy="78%" rx="84%" ry="72%">
            <Stop offset="0" stopColor={third} stopOpacity="0.64" />
            <Stop offset="0.54" stopColor={first} stopOpacity="0.24" />
            <Stop offset="1" stopColor={second} stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="playerGradientB" x1="1" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={third} stopOpacity="0.56" />
            <Stop offset="0.52" stopColor={first} stopOpacity="0.2" />
            <Stop offset="1" stopColor={second} stopOpacity="0.62" />
          </LinearGradient>
        </Defs>
        <Rect x="-20" y="-20" width="140" height="140" fill="url(#playerGradientA)" />
        <Rect x="-20" y="-20" width="140" height="140" fill="url(#playerGradientB)" opacity="0.72" />
        <Rect x="-20" y="-20" width="140" height="140" fill="url(#playerGlowA)" opacity="0.9" />
        <Rect x="-20" y="-20" width="140" height="140" fill="url(#playerGlowB)" opacity="0.82" />
      </Svg>
    </Animated.View>
  );
}

export function PlayerGradientBackground({ colors }: PlayerGradientBackgroundProps) {
  const drift = useRef(new Animated.Value(0)).current;
  const transition = useRef(new Animated.Value(1)).current;
  const previousColorsRef = useRef(colors);
  const [previousColors, setPreviousColors] = useState(colors);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, { toValue: 1, duration: 12000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0, duration: 12000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [drift]);

  useEffect(() => {
    if (previousColorsRef.current.join(",") === colors.join(",")) return;
    setPreviousColors(previousColorsRef.current);
    previousColorsRef.current = colors;
    transition.stopAnimation();
    transition.setValue(0);
    Animated.timing(transition, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
  }, [colors, transition]);

  const oldOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <GradientLayer colors={previousColors} opacity={oldOpacity} drift={drift} reverse />
      <GradientLayer colors={colors} opacity={transition} drift={drift} />
      <View pointerEvents="none" style={styles.readabilityOverlay} />
    </View>
  );
}

const styles = StyleSheet.create({
  readabilityOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.16)" },
});
