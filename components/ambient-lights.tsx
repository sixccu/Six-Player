import type { AudioPlayer, AudioSample } from "expo-audio";
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from "react-native";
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
};

export function AmbientLights({ color = "#303030", colors, audioPlayer, audioSamplingEnabled = false }: AmbientLightsProps) {
  const { width } = useWindowDimensions();
  const firstDrift = useRef(new Animated.Value(0)).current;
  const secondDrift = useRef(new Animated.Value(0.5)).current;
  const audioPulse = useRef(new Animated.Value(0)).current;
  const audioMotion = useRef(new Animated.Value(0)).current;
  const palette = colors?.length ? colors : [color, color];
  const travelDistance = Math.max(width + 720, 1200);

  useEffect(() => {
    let cancelled = false;
    const runAcross = (value: Animated.Value, startAt: number, duration: number) => {
      if (cancelled) return;
      value.setValue(startAt);
      const remaining = Math.max(1, duration * (1 - startAt));
      Animated.timing(value, { toValue: 1, duration: remaining, easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => {
        if (!finished || cancelled) return;
        // Both endpoints are outside the viewport, so repositioning is invisible.
        runAcross(value, 0, duration);
      });
    };

    runAcross(firstDrift, 0, 19000);
    runAcross(secondDrift, 0.5, 23000);
    return () => {
      cancelled = true;
      firstDrift.stopAnimation();
      secondDrift.stopAnimation();
    };
  }, [firstDrift, secondDrift, travelDistance]);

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

  const firstTranslateX = firstDrift.interpolate({ inputRange: [0, 1], outputRange: [width + 180, -travelDistance] });
  const secondTranslateX = secondDrift.interpolate({ inputRange: [0, 1], outputRange: [width + 420, -travelDistance - 160] });
  const audioScale = audioPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] });
  const firstAudioX = audioMotion.interpolate({ inputRange: [-1, 1], outputRange: [-8, 8] });
  const secondAudioX = audioMotion.interpolate({ inputRange: [-1, 1], outputRange: [6, -6] });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.ambientOne, { backgroundColor: withAlpha(palette[0], 0.46) }, { transform: [{ translateX: Animated.add(firstTranslateX, firstAudioX) }, { scale: audioScale }] }]} />
      <Animated.View style={[styles.ambientTwo, { backgroundColor: withAlpha(palette[1] ?? palette[0], 0.42) }, { transform: [{ translateX: Animated.add(secondTranslateX, secondAudioX) }, { scale: audioScale }] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  ambientOne: { position: "absolute", width: 420, height: 420, borderRadius: 210, top: -90, left: 0 },
  ambientTwo: { position: "absolute", width: 390, height: 390, borderRadius: 195, bottom: -115, left: 0 },
});
