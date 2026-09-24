import { useEffect, useRef, useState } from "react";
import { Animated, Easing, ImageSourcePropType, StyleSheet, View } from "react-native";

type PlayerGradientBackgroundProps = {
  image: ImageSourcePropType;
};

export function PlayerGradientBackground({ image }: PlayerGradientBackgroundProps) {
  const drift = useRef(new Animated.Value(0)).current;
  const transition = useRef(new Animated.Value(1)).current;
  const previousImageRef = useRef(image);
  const [previousImage, setPreviousImage] = useState(image);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, {
          toValue: 1,
          duration: 22000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(drift, {
          toValue: 0,
          duration: 22000,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [drift]);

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
  const newOpacity = transition;
  const scale = drift.interpolate({ inputRange: [0, 1], outputRange: [1.08, 1.14] });
  const translateX = drift.interpolate({ inputRange: [0, 1], outputRange: [-12, 12] });
  const translateY = drift.interpolate({ inputRange: [0, 1], outputRange: [10, -10] });
  const imageTransform = [{ translateX }, { translateY }, { scale }];

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.Image
        source={previousImage}
        blurRadius={54}
        resizeMode="cover"
        style={[styles.cover, { opacity: oldOpacity, transform: imageTransform }]}
      />
      <Animated.Image
        source={image}
        blurRadius={54}
        resizeMode="cover"
        style={[styles.cover, { opacity: newOpacity, transform: imageTransform }]}
      />
      <View pointerEvents="none" style={styles.colorWash} />
      <View pointerEvents="none" style={styles.readabilityOverlay} />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFillObject,
  },
  colorWash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(255,255,255,0.045)",
  },
  readabilityOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.25)",
  },
});
