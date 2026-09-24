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

    // The final keyframe returns to the starting phase; resetBeforeIteration=false
    // lets the next loop continue naturally instead of snapping back.
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(phase, { toValue: 0.18, duration: 2000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.42, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.68, duration: 2400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.86, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.82, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.56, duration: 2400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0.28, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(phase, { toValue: 0, duration: 1200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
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
      duration: 1200,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [image, transition]);

  const oldOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const scale = phase.interpolate({ inputRange: [0, 0.18, 0.42, 0.68, 0.86, 1], outputRange: [1.08, 1.092, 1.105, 1.095, 1.085, 1.08] });
  const scaleX = phase.interpolate({ inputRange: [0, 0.25, 0.52, 0.78, 1], outputRange: [1, 1.012, 0.995, 1.01, 1] });
  const scaleY = phase.interpolate({ inputRange: [0, 0.25, 0.52, 0.78, 1], outputRange: [1, 0.995, 1.012, 1.002, 1] });
  const translateX = phase.interpolate({ inputRange: [0, 0.2, 0.45, 0.7, 0.9, 1], outputRange: [-7, -1, 5, 2, -4, -7] });
  const translateY = phase.interpolate({ inputRange: [0, 0.2, 0.45, 0.7, 0.9, 1], outputRange: [5, 1, -4, 3, 1, 5] });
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
