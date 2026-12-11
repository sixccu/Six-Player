import type { AudioSample, SixMedia3Player as AudioPlayer } from "@/lib/media3-player";
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { analyzeAudioSample, createAudioReactivityState } from "@/lib/audio-reactivity";
function withAlpha(hex: string, alpha: number) {
  const normalized = hex.replace("#", "");
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgba(${Number.isFinite(red) ? red : 48}, ${Number.isFinite(green) ? green : 48}, ${Number.isFinite(blue) ? blue : 48}, ${alpha})`;
}
type AmbientLightsProps = {
  color?: string;
  colors?: string[];
  audioPlayer?: AudioPlayer;
  audioSamplingEnabled?: boolean;
  active?: boolean;
};
export function AmbientLights({ color = "#303030", colors, audioPlayer, audioSamplingEnabled = false, active = true }: AmbientLightsProps) {
  const drift = useRef(new Animated.Value(0)).current;
  const audioPulse = useRef(new Animated.Value(0)).current;
  const audioMotion = useRef(new Animated.Value(0)).current;
  const palette = colors?.length ? colors : [color, color];
  useEffect(() => {
    if (!active) {
      drift.stopAnimation();
      return undefined;
    }
    const driftAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, { toValue: 1, duration: 18000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0, duration: 18000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    driftAnimation.start();
    return () => {
      driftAnimation.stop();
      drift.stopAnimation();
    };
  }, [active, drift]);
  useEffect(() => {
    audioPulse.stopAnimation();
    audioMotion.stopAnimation();
    audioPulse.setValue(0);
    audioMotion.setValue(0);
    if (!audioPlayer || !audioSamplingEnabled) return;
    const reactivityState = createAudioReactivityState();
    let lastTimestamp = -1;
    const onAudioSample = (sample: AudioSample) => {
      if (!sample || !Array.isArray(sample.channels)) return;
      if (Number.isFinite(sample.timestamp) && sample.timestamp === lastTimestamp) return;
      lastTimestamp = sample.timestamp;
      const metrics = analyzeAudioSample(sample, reactivityState);
      audioPulse.setValue(metrics.pulse);
      audioMotion.setValue(metrics.signedMotion);
    };
    try {
      audioPlayer.setAudioSamplingEnabled(true);
      const subscription = audioPlayer.addListener("audioSampleUpdate", onAudioSample);
      return () => {
        audioPlayer.setAudioSamplingEnabled(false);
        subscription.remove();
        audioPulse.stopAnimation();
        audioMotion.stopAnimation();
        audioPulse.setValue(0);
        audioMotion.setValue(0);
      };
    } catch {
      audioPlayer.setAudioSamplingEnabled(false);
      return undefined;
    }
  }, [audioPlayer, audioSamplingEnabled, audioMotion, audioPulse]);
  const translateX = drift.interpolate({ inputRange: [0, 1], outputRange: [-90, 80] });
  const translateY = drift.interpolate({ inputRange: [0, 1], outputRange: [50, -20] });
  const secondTranslateX = Animated.multiply(translateX, -0.55);
  const secondTranslateY = Animated.multiply(translateY, -0.4);
  const audioScale = audioPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] });
  const firstAudioX = audioMotion.interpolate({ inputRange: [-1, 1], outputRange: [-18, 18] });
  const firstAudioY = audioMotion.interpolate({ inputRange: [-1, 1], outputRange: [8, -8] });
  const secondAudioX = audioMotion.interpolate({ inputRange: [-1, 1], outputRange: [14, -14] });
  const secondAudioY = audioMotion.interpolate({ inputRange: [-1, 1], outputRange: [-6, 6] });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.ambientOne, { backgroundColor: withAlpha(palette[0], 0.46) }, { transform: [{ translateX: Animated.add(translateX, firstAudioX) }, { translateY: Animated.add(translateY, firstAudioY) }, { scale: audioScale }] }]} />
      <Animated.View style={[styles.ambientTwo, { backgroundColor: withAlpha(palette[1] ?? palette[0], 0.42) }, { transform: [{ translateX: Animated.add(secondTranslateX, secondAudioX) }, { translateY: Animated.add(secondTranslateY, secondAudioY) }, { scale: audioScale }] }]} />
    </View>
  );
}
const styles = StyleSheet.create({
  ambientOne: { position: "absolute", width: 350, height: 350, borderRadius: 175, top: -78, left: -150 },
  ambientTwo: { position: "absolute", width: 320, height: 320, borderRadius: 160, bottom: -96, right: -136 },
});
