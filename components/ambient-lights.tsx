import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

function withAlpha(hex: string, alpha: number) {
  const normalized = hex.replace("#", "");
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgba(${Number.isFinite(red) ? red : 255}, ${Number.isFinite(green) ? green : 255}, ${Number.isFinite(blue) ? blue : 255}, ${alpha})`;
}

export function AmbientLights({ color = "#ffffff" }: { color?: string }) {
  const drift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const driftAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: 1,
          duration: 18000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: 18000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    driftAnimation.start();
    return () => driftAnimation.stop();
  }, [drift]);

  const translateX = drift.interpolate({ inputRange: [0, 1], outputRange: [-90, 80] });
  const translateY = drift.interpolate({ inputRange: [0, 1], outputRange: [50, -20] });
  const secondTranslateX = Animated.multiply(translateX, -0.55);
  const secondTranslateY = Animated.multiply(translateY, -0.4);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          styles.ambientOne,
          { backgroundColor: withAlpha(color, 0.2) },
          { transform: [{ translateX }, { translateY }] },
        ]}
      />
      <Animated.View
        style={[
          styles.ambientTwo,
          { backgroundColor: withAlpha(color, 0.2) },
          { transform: [{ translateX: secondTranslateX }, { translateY: secondTranslateY }] },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  ambientOne: {
    position: "absolute",
    width: 460,
    height: 460,
    borderRadius: 230,
    top: 90,
    left: -220,
  },
  ambientTwo: {
    position: "absolute",
    width: 410,
    height: 410,
    borderRadius: 205,
    bottom: -80,
    right: -180,
  },
});
