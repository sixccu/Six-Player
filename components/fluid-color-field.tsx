import { useEffect, useMemo, useRef, type ReactElement } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";
import { Defs, Path, RadialGradient, Stop, Svg } from "react-native-svg";
import {
  buildFluidBlobs,
  FLUID_CLOCK_DURATIONS,
  FLUID_CORE_PEAK_ALPHA,
  coreFalloff,
  hexToRgba,
  type FluidBlobSpec,
} from "@/lib/fluid-palette";
import { organicCorePath } from "@/lib/fluid-shape";

/**
 * Three clocks drive the whole field. Because every mass and every light wraps
 * its own sampling curve with its own phase, the composition never visibly
 * restarts while no element owns a private timer or a private animated value.
 */
export const FLUID_FIELD_CLOCK_DURATIONS = [FLUID_CLOCK_DURATIONS[0], FLUID_CLOCK_DURATIONS[1], FLUID_CLOCK_DURATIONS[2]] as const;

/** Sampling resolution of the movement curves. */
const CURVE_SAMPLES = 12;

/** Fixed, already-blended frame shown when reduced motion is requested. */
const STATIC_FIELD_PHASE = 0.5;

/**
 * Radius of the gradient inside a light's own 0..100 drawing box. The light is
 * therefore 80% of its box, which leaves room for the irregular contour.
 */
const CORE_GRADIENT_RADIUS = 40;

/** Mean radius of the irregular contour, slightly inside the gradient extent. */
const CORE_CONTOUR_RADIUS = 34;

/** Contour wobble, which is what gives each light an irregular soft border. */
const CORE_CONTOUR_WOBBLE = 0.46;
const supportsNativeBlur = Platform.OS === "android" && Number(Platform.Version) >= 31;

/** Gradient stops used by every light, at equal steps of its radius. */
const GRADIENT_STEPS = [0.16, 0.38, 0.62, 0.82, 1] as const;

/**
 * Builds the soft stops of a light. `react-native-svg` types gradient children as
 * an array of elements, so the whole list — including the opaque centre — is
 * built explicitly and passed as a single array.
 */
function buildGradientStops(color: string, peak: number): ReactElement[] {
  return [
    <Stop key="centre" offset={0} stopColor={color} stopOpacity={Number(peak.toFixed(4))} />,
    ...GRADIENT_STEPS.map((step) => (
      <Stop
        key={step}
        offset={step}
        stopColor={color}
        stopOpacity={Number((peak * coreFalloff(step)).toFixed(4))}
      />
    )),
  ];
}

type CurveSample = { t: number; value: number };
type NumericRange = { inputRange: number[]; outputRange: number[] };
type DegreesRange = { inputRange: number[]; outputRange: `${number}deg`[] };
type PercentValue = `${number}%`;

/**
 * Turns a periodic curve into an animation range that can start at an arbitrary
 * point of the cycle. Sampling positions rotate together with their values, so
 * the curve keeps its exact shape and only the loop entry point moves.
 */
function wrapCurve(samples: CurveSample[], phase: number): NumericRange {
  const normalizedPhase = ((phase % 1) + 1) % 1;
  if (!normalizedPhase) {
    return {
      inputRange: samples.map((sample) => sample.t),
      outputRange: samples.map((sample) => sample.value),
    };
  }
  const rotated = samples
    .map((sample) => ({ t: (sample.t + normalizedPhase) % 1, value: sample.value }))
    .sort((first, second) => first.t - second.t);
  return {
    inputRange: rotated.map((sample) => sample.t),
    outputRange: rotated.map((sample) => sample.value),
  };
}

/**
 * Smooth closed travel curve: a fundamental plus a quieter harmonic, both
 * periodic, so a mass never jumps and never leaves its anchor region.
 */
function travelCurve(amplitude: number, clockPhase: number, secondary = 0.42): CurveSample[] {
  const samples: CurveSample[] = [];
  for (let index = 0; index < CURVE_SAMPLES; index += 1) {
    const t = index / (CURVE_SAMPLES - 1);
    samples.push({
      t,
      value:
        amplitude *
        (Math.sin(2 * Math.PI * t + clockPhase) + secondary * Math.sin(4 * Math.PI * t + clockPhase * 1.73)) *
        0.5,
    });
  }
  return samples;
}

/** Non-uniform scaling is what visibly "melts" one mass into its neighbours. */
function morphCurve(amplitude: number, clockPhase: number): CurveSample[] {
  return travelCurve(amplitude * 2, clockPhase, 0.26).map((sample) => ({ t: sample.t, value: 1 + sample.value }));
}

/** Slow rotation curve, in degrees. */
function rotateCurve(amplitude: number, clockPhase: number): CurveSample[] {
  return travelCurve(amplitude * 2, clockPhase, 0.28).map((sample) => ({ t: sample.t, value: sample.value }));
}

function degreesRange(curve: CurveSample[], phase: number): DegreesRange {
  const range = wrapCurve(curve, phase);
  return {
    inputRange: range.inputRange,
    outputRange: range.outputRange.map((value) => `${value.toFixed(3)}deg` as `${number}deg`),
  };
}

type PhaseClock = { value: Animated.Value; duration: number };

/**
 * Runs one seamless mirror loop of a clock until cleaned up. Mirrored playback
 * retraces a periodic curve backwards, which is continuous, and the starting
 * phase keeps every clock apart from the very first frame.
 */
function startPhaseClock(clock: PhaseClock, phase: number) {
  const loop = Animated.loop(
    Animated.sequence([
      Animated.timing(clock.value, { toValue: 1, duration: clock.duration / 2, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(clock.value, { toValue: 0, duration: clock.duration / 2, easing: Easing.linear, useNativeDriver: true }),
    ]),
  );
  clock.value.setValue(phase);
  loop.start();
  return () => {
    loop.stop();
    clock.value.stopAnimation();
  };
}

type FluidBlobProps = {
  blob: FluidBlobSpec;
  palette: string[];
  layerId: string;
  index: number;
  width: number;
  height: number;
  clocks: Animated.Value[];
};

/**
 * One oversized, extremely diffuse colour region. It drifts, stretches and rotates
 * on the native driver; a single irregular gradient keeps each colour distinct
 * while avoiding extra SVG/image layers per animated region.
 */
function FluidBlob({ blob, palette, layerId, index, width, height, clocks }: FluidBlobProps) {
  const massWidth = width * blob.width;
  const massHeight = height * blob.height;
  const clockCount = clocks.length;
  const blobClock = clocks[blob.clock % clockCount];
  const secondClock = clocks[(blob.clock + 1) % clockCount];
  const thirdClock = clocks[(blob.clock + 2) % clockCount];

  const driftX = massWidth * blob.driftX;
  const driftY = massHeight * blob.driftY;

  const translateX = Animated.add(
    blobClock.interpolate(wrapCurve(travelCurve(driftX, 0.4 * blob.direction), blob.phase)),
    secondClock.interpolate(wrapCurve(travelCurve(driftX * 0.42, 2.1 * blob.direction), (blob.phase + 0.37) % 1)),
  );
  const translateY = Animated.add(
    thirdClock.interpolate(wrapCurve(travelCurve(driftY, 1.15 * blob.direction), (blob.phase + 0.5) % 1)),
    secondClock.interpolate(wrapCurve(travelCurve(driftY * 0.48, 2.75 * blob.direction), (blob.phase + 0.13) % 1)),
  );

  const scaleX = blobClock.interpolate(wrapCurve(morphCurve(blob.morph, 0.9), blob.phase));
  const scaleY = secondClock.interpolate(wrapCurve(morphCurve(blob.morph * 0.86, 0.35), (blob.phase + 0.41) % 1));
  const rotate = blobClock.interpolate(degreesRange(rotateCurve(blob.rotate, 0.6), blob.phase));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.blob,
        {
          left: `${blob.left * 100}%`,
          top: `${blob.top * 100}%`,
          width: massWidth,
          height: massHeight,
          transform: [{ translateX }, { translateY }, { scaleX }, { scaleY }, { rotate }],
        },
      ]}
    >
      {blob.cores.map((core, coreIndex) => {
        const reference = Math.hypot(massWidth, massHeight);
        const size = reference * core.r;
        const gradientId = `${layerId}-b${index}-c${coreIndex}`;
        const color = palette[(blob.colorIndex + coreIndex * 2) % palette.length] ?? palette[0];
        const peak = FLUID_CORE_PEAK_ALPHA * core.strength * blob.opacity;
        const path = organicCorePath(
          index * 7.13 + coreIndex * 2.77 + 0.4,
          50,
          50,
          CORE_CONTOUR_RADIUS,
          CORE_CONTOUR_WOBBLE,
          12,
        );
        return (
          <Animated.View
            key={gradientId}
            pointerEvents="none"
            style={[
              styles.core,
              {
                width: size,
                height: size,
                marginLeft: -size / 2,
                marginTop: -size / 2,
                left: `${core.cx * 100}%` as PercentValue,
                top: `${core.cy * 100}%` as PercentValue,
                opacity: 0.96,
              },
            ]}
          >
            <Svg width="100%" height="100%" viewBox="0 0 100 100">
              <Defs>
                <RadialGradient id={gradientId} gradientUnits="userSpaceOnUse" cx={50} cy={50} r={CORE_GRADIENT_RADIUS}>
                  {buildGradientStops(color, peak)}
                </RadialGradient>
              </Defs>
              <Path d={path} fill={`url(#${gradientId})`} />
            </Svg>
          </Animated.View>
        );
      })}
    </Animated.View>
  );
}

type FluidColorFieldProps = {
  palette: string[];
  baseColor: string;
  layerId: string;
  reduceMotion: boolean;
  isPlaying: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  quality?: "high" | "medium" | "low";
  baseOpacity?: number;
};

/**
 * A full-surface field of huge, extremely diffuse colour masses, mixed the way
 * the Apple Music now-playing backdrop mixes them.
 *
 * The field always covers the whole surface: masses are oversized, anchored
 * off-screen and every light fades to fully transparent inside its own box, so no
 * geometric shape, circle or hard edge can become visible at any window size.
 */
export function FluidColorField({
  palette,
  baseColor,
  layerId,
  reduceMotion,
  isPlaying,
  x,
  y,
  width,
  height,
  quality = "high",
  baseOpacity = 1,
}: FluidColorFieldProps) {
  const blobSpecs = useMemo(() => {
    const limit = quality === "low" ? 3 : quality === "medium" ? 4 : 6;
    return buildFluidBlobs(palette.length).slice(0, limit);
  }, [palette.length, quality]);
  const clockA = useRef(new Animated.Value(0)).current;
  const clockB = useRef(new Animated.Value(0)).current;
  const clockC = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      clockA.setValue(STATIC_FIELD_PHASE);
      clockB.setValue(STATIC_FIELD_PHASE * 0.7);
      clockC.setValue(STATIC_FIELD_PHASE * 1.3);
      return undefined;
    }
    // Paused playback slows the field down instead of freezing it, keeping the
    // calm living backdrop the reference app shows in every state.
    const speed = isPlaying ? 1 : 1.55;
    const stopA = startPhaseClock({ value: clockA, duration: FLUID_FIELD_CLOCK_DURATIONS[0] * speed }, 0.13);
    const stopB = startPhaseClock({ value: clockB, duration: FLUID_FIELD_CLOCK_DURATIONS[1] * speed }, 0.61);
    const stopC = startPhaseClock({ value: clockC, duration: FLUID_FIELD_CLOCK_DURATIONS[2] * speed }, 0.37);
    return () => {
      stopA();
      stopB();
      stopC();
    };
  }, [clockA, clockB, clockC, isPlaying, reduceMotion]);

  return (
    <View pointerEvents="none" style={[styles.field, { left: x, top: y, width, height }, supportsNativeBlur && styles.nativeBlurField]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: hexToRgba(baseColor, baseOpacity) }]} />
      {blobSpecs.map((blob, index) => (
        <FluidBlob
          key={`${layerId}-${index}`}
          blob={blob}
          palette={palette}
          layerId={layerId}
          index={index}
          width={width}
          height={height}
          clocks={[clockA, clockB, clockC]}
        />
      ))}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: hexToRgba(palette[0], 0.04) }]} />
    </View>
  );
}

export { STATIC_FIELD_PHASE };

const styles = StyleSheet.create({
  field: { position: "absolute", overflow: "hidden" },
  nativeBlurField: { filter: [{ blur: 20 }] },
  blob: { position: "absolute" },
  core: { position: "absolute" },
});
