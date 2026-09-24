import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, ImageSourcePropType, StyleSheet, View } from "react-native";

type PlayerGradientBackgroundProps = {
  image: ImageSourcePropType;
  isPlaying?: boolean;
};

export function PlayerGradientBackground({ image, isPlaying = true }: PlayerGradientBackgroundProps) {
  const drift = useRef(new Animated.Value(0)).current;
  const transition = useRef(new Animated.Value(1)).current;
  const previousImageRef = useRef(image);
  const animationRef = useRef<Animated.CompositeAnimation | null>(null);
  const [previousImage, setPreviousImage] = useState(image);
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
    animationRef.current?.stop();
    animationRef.current = null;
    if (reduceMotion || !isPlaying) return;

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, { toValue: 0.18, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0.46, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0.72, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0.94, duration: 2300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0.78, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0.5, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0.22, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    animationRef.current = animation;
    animation.start();
    return () => {
      animation.stop();
      if (animationRef.current === animation) animationRef.current = null;
    };
  }, [drift, isPlaying, reduceMotion]);

  useEffect(() => {
    const previous = previousImageRef.current;
    if (JSON.stringify(previous) === JSON.stringify(image)) return;

    setPreviousImage(previous);
    previousImageRef.current = image;
    transition.stopAnimation();
    transition.setValue(0);
    Animated.timing(transition, {
      toValue: 1,
      duration: 1200,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [image, transition]);

  const oldOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const scale = drift.interpolate({ inputRange: [0, 0.46, 0.94, 1], outputRange: [1.08, 1.095, 1.11, 1.08] });
  const translateX = drift.interpolate({ inputRange: [0, 0.46, 0.94, 1], outputRange: [-7, 3, 7, -7] });
  const translateY = drift.interpolate({ inputRange: [0, 0.46, 0.94, 1], outputRange: [5, -3, 4, 5] });
  const imageTransform = [{ translateX }, { translateY }, { scale }];

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.Image source={previousImage} blurRadius={54} resizeMode="cover" style={[styles.cover, { opacity: oldOpacity, transform: imageTransform }]} />
      <Animated.Image source={image} blurRadius={54} resizeMode="cover" style={[styles.cover, { opacity: transition, transform: imageTransform }]} />
      <View pointerEvents="none" style={styles.colorWash} />
      <View pointerEvents="none" style={styles.readabilityOverlay} />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFillObject },
  colorWash: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(255,255,255,0.045)" },
  readabilityOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.25)" },
});
