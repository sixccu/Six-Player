import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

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
  const translateX = drift.interpolate({ inputRange: [0, 1], outputRange: reverse ? [48, -34] : [-34, 48] });
  const translateY = drift.interpolate({ inputRange: [0, 1], outputRange: reverse ? [-28, 42] : [42, -28] });

  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity, transform: [{ translateX }, { translateY }, { scale: 1.18 }] }]}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="playerGradientA" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={first} stopOpacity="0.98" />
            <Stop offset="0.48" stopColor={second} stopOpacity="0.78" />
            <Stop offset="1" stopColor={third} stopOpacity="0.92" />
          </LinearGradient>
          <LinearGradient id="playerGradientB" x1="1" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={third} stopOpacity="0.56" />
            <Stop offset="0.52" stopColor={first} stopOpacity="0.2" />
            <Stop offset="1" stopColor={second} stopOpacity="0.62" />
          </LinearGradient>
        </Defs>
        <Rect x="-20" y="-20" width="140" height="140" fill="url(#playerGradientA)" />
        <Rect x="-20" y="-20" width="140" height="140" fill="url(#playerGradientB)" opacity="0.72" />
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
  readabilityOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.18)" },
});
