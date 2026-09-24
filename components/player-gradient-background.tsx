import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, ImageSourcePropType, StyleSheet, View } from "react-native";

type PlayerGradientBackgroundProps = {
  image: ImageSourcePropType;
  isPlaying?: boolean;
};

export function PlayerGradientBackground({ image, isPlaying = true }: PlayerGradientBackgroundProps) {
  const phase = useRef(new Animated.Value(0)).current;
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
        Animated.timing(phase, { toValue: 0.18, duration: 620, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.42, duration: 760, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.68, duration: 820, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.86, duration: 760, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 1, duration: 760, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.82, duration: 760, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.56, duration: 820, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.28, duration: 420, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0, duration: 420, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
      { resetBeforeIteration: false },
    );
    animationRef.current = animation;
    animation.start();
    return () => {
      animation.stop();
      if (animationRef.current === animation) animationRef.current = null;
    };
  }, [isPlaying, phase, reduceMotion]);

  useEffect(() => {
    const previous = previousImageRef.current;
    if (JSON.stringify(previous) === JSON.stringify(image)) return;
    setPreviousImage(previous);
    previousImageRef.current = image;
    transition.stopAnimation();
    transition.setValue(0);
    Animated.timing(transition, {
      toValue: 1,
      duration: 1000,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [image, transition]);

  const oldOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const scale = phase.interpolate({ inputRange: [0, 0.18, 0.42, 0.68, 0.86, 1], outputRange: [1.06, 1.105, 1.16, 1.14, 1.085, 1.06] });
  const scaleX = phase.interpolate({ inputRange: [0, 0.25, 0.52, 0.78, 1], outputRange: [1, 1.035, 0.97, 1.03, 1] });
  const scaleY = phase.interpolate({ inputRange: [0, 0.25, 0.52, 0.78, 1], outputRange: [1, 0.965, 1.04, 0.98, 1] });
  const translateX = phase.interpolate({ inputRange: [0, 0.2, 0.45, 0.7, 0.9, 1], outputRange: [-18, -3, 15, 6, -12, -18] });
  const translateY = phase.interpolate({ inputRange: [0, 0.2, 0.45, 0.7, 0.9, 1], outputRange: [11, 2, -11, 8, 2, 11] });
  const imageTransform = [{ translateX }, { translateY }, { scale }, { scaleX }, { scaleY }];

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
