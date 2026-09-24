import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, ImageSourcePropType, StyleSheet, useWindowDimensions, View } from "react-native";

type PlayerGradientBackgroundProps = {
  image: ImageSourcePropType;
  isPlaying?: boolean;
};

type FluidRegionProps = {
  image: ImageSourcePropType;
  phase: Animated.Value;
  width: number;
  height: number;
  left: number;
  top: number;
  widthRatio: number;
  heightRatio: number;
  opacity: number;
  direction: 1 | -1;
};

function FluidRegion({ image, phase, width, height, left, top, widthRatio, heightRatio, opacity, direction }: FluidRegionProps) {
  const regionWidth = width * widthRatio;
  const regionHeight = height * heightRatio;
  const innerWidth = regionWidth * 1.75;
  const innerHeight = regionHeight * 1.75;
  const translateX = phase.interpolate({
    inputRange: [0, 0.2, 0.43, 0.67, 0.84, 1],
    outputRange: direction === 1 ? [-innerWidth * 0.2, innerWidth * 0.06, -innerWidth * 0.1, innerWidth * 0.13, -innerWidth * 0.03, -innerWidth * 0.2] : [innerWidth * 0.12, -innerWidth * 0.08, innerWidth * 0.16, -innerWidth * 0.12, innerWidth * 0.04, innerWidth * 0.12],
  });
  const translateY = phase.interpolate({
    inputRange: [0, 0.25, 0.5, 0.74, 1],
    outputRange: direction === 1 ? [-innerHeight * 0.08, innerHeight * 0.11, -innerHeight * 0.14, innerHeight * 0.07, -innerHeight * 0.08] : [innerHeight * 0.1, -innerHeight * 0.12, innerHeight * 0.08, -innerHeight * 0.06, innerHeight * 0.1],
  });
  const scaleX = phase.interpolate({ inputRange: [0, 0.27, 0.54, 0.78, 1], outputRange: [1.02, 0.94, 1.09, 0.97, 1.02] });
  const scaleY = phase.interpolate({ inputRange: [0, 0.22, 0.51, 0.8, 1], outputRange: [0.98, 1.08, 0.93, 1.06, 0.98] });
  const rotate = phase.interpolate({ inputRange: [0, 0.3, 0.6, 0.82, 1], outputRange: direction === 1 ? ["-1deg", "1.4deg", "-0.8deg", "1deg", "-1deg"] : ["1deg", "-1.2deg", "0.9deg", "-1deg", "1deg"] });

  return (
    <Animated.View pointerEvents="none" style={[styles.region, { left, top, width: regionWidth, height: regionHeight, borderRadius: Math.max(regionWidth, regionHeight) * 0.42, opacity }]}>
      <Animated.Image
        source={image}
        blurRadius={54}
        resizeMode="cover"
        style={[styles.regionImage, { width: innerWidth, height: innerHeight, left: -innerWidth * 0.21, top: -innerHeight * 0.21, transform: [{ translateX }, { translateY }, { scaleX }, { scaleY }, { rotate }] }]}
      />
    </Animated.View>
  );
}

export function PlayerGradientBackground({ image, isPlaying = true }: PlayerGradientBackgroundProps) {
  const { width, height } = useWindowDimensions();
  const phaseA = useRef(new Animated.Value(0)).current;
  const phaseB = useRef(new Animated.Value(0.31)).current;
  const phaseC = useRef(new Animated.Value(0.67)).current;
  const transition = useRef(new Animated.Value(1)).current;
  const previousImageRef = useRef(image);
  const animationRef = useRef<Animated.CompositeAnimation[]>([]);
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
    animationRef.current.forEach((animation) => animation.stop());
    animationRef.current = [];
    if (reduceMotion || !isPlaying) return;

    const makeMotion = (phase: Animated.Value, duration: number, delay: number) => {
      phase.setValue(phase === phaseA ? 0 : phase === phaseB ? 0.31 : 0.67);
      return Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(phase, { toValue: 0.23, duration: duration * 0.21, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(phase, { toValue: 0.51, duration: duration * 0.27, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(phase, { toValue: 0.78, duration: duration * 0.26, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(phase, { toValue: 1, duration: duration * 0.26, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
        { resetBeforeIteration: true },
      );
    };

    const motions = [makeMotion(phaseA, 14500, 0), makeMotion(phaseB, 17100, 900), makeMotion(phaseC, 21300, 1700)];
    animationRef.current = motions;
    motions.forEach((animation) => animation.start());
    return () => motions.forEach((animation) => animation.stop());
  }, [isPlaying, phaseA, phaseB, phaseC, reduceMotion]);

  useEffect(() => {
    const previous = previousImageRef.current;
    if (JSON.stringify(previous) === JSON.stringify(image)) return;
    setPreviousImage(previous);
    previousImageRef.current = image;
    transition.stopAnimation();
    transition.setValue(0);
    Animated.timing(transition, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
  }, [image, transition]);

  const oldOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const activeOpacity = transition;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.Image source={previousImage} blurRadius={54} resizeMode="cover" style={[styles.cover, { opacity: oldOpacity }]} />
      <Animated.Image source={image} blurRadius={54} resizeMode="cover" style={[styles.cover, { opacity: activeOpacity }]} />
      <View pointerEvents="none" style={styles.regionLayer}>
        <FluidRegion image={image} phase={phaseA} width={width} height={height} left={-width * 0.16} top={height * 0.02} widthRatio={0.82} heightRatio={0.62} opacity={0.13} direction={1} />
        <FluidRegion image={image} phase={phaseB} width={width} height={height} left={width * 0.34} top={height * 0.2} widthRatio={0.86} heightRatio={0.58} opacity={0.1} direction={-1} />
        <FluidRegion image={image} phase={phaseC} width={width} height={height} left={width * 0.04} top={height * 0.52} widthRatio={0.94} heightRatio={0.56} opacity={0.08} direction={1} />
      </View>
      <View pointerEvents="none" style={styles.colorWash} />
      <View pointerEvents="none" style={styles.readabilityOverlay} />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFillObject },
  regionLayer: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
  region: { position: "absolute", overflow: "hidden" },
  regionImage: { position: "absolute" },
  colorWash: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(255,255,255,0.045)" },
  readabilityOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.25)" },
});
