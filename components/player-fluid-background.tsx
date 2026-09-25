import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  StyleSheet,
  useWindowDimensions,
  View,
  type ImageSourcePropType,
  type ViewStyle,
} from "react-native";
import { FluidColorField } from "@/components/fluid-color-field";

export type PlayerFluidBackgroundProps = {
  palette: string[];
  baseColor: string;
  coverImage?: ImageSourcePropType;
  isPlaying?: boolean;
};

type ArtworkLayer = {
  key: string;
  palette: string[];
  baseColor: string;
  coverImage?: ImageSourcePropType;
};

type ArtworkMassSpec = {
  diameter: number;
  left: number;
  top: number;
  opacity: number;
  turn: number;
  colorIndex: number;
};

const OVERSCAN_X = 32;
const OVERSCAN_Y = 48;
const ARTWORK_BLUR_RADIUS = 96;
const TRANSITION_DURATION = 1400;
const ARTWORK_ROTATION_DURATION = 110000;

function imageSourceKey(source?: ImageSourcePropType) {
  if (source === undefined) return "no-cover";
  if (typeof source === "number") return `asset:${source}`;
  try {
    return JSON.stringify(source);
  } catch {
    return String(source);
  }
}

function layerKey(palette: string[], baseColor: string, coverImage?: ImageSourcePropType) {
  return `${baseColor}|${palette.join(",")}|${imageSourceKey(coverImage)}`;
}

function makeArtworkMasses(width: number, height: number): ArtworkMassSpec[] {
  const longestSide = Math.max(width, height);
  const backgroundDiameter = longestSide * 3;
  const middleDiameter = longestSide * 1.75;
  const lowerDiameter = longestSide * 1.48;
  const upperDiameter = longestSide * 1.12;

  return [
    {
      diameter: backgroundDiameter,
      left: (width - backgroundDiameter) / 2,
      top: (height - backgroundDiameter) / 2,
      opacity: 0.76,
      turn: -1,
      colorIndex: 0,
    },
    {
      diameter: middleDiameter,
      left: width * 0.43 - middleDiameter / 2,
      top: height * 0.36 - middleDiameter / 2,
      opacity: 0.48,
      turn: 2,
      colorIndex: 1,
    },
    {
      diameter: lowerDiameter,
      left: -lowerDiameter * 0.48,
      top: height - lowerDiameter * 0.55,
      opacity: 0.4,
      turn: 3,
      colorIndex: 2,
    },
    {
      diameter: upperDiameter,
      left: width - upperDiameter * 0.53,
      top: -upperDiameter * 0.47,
      opacity: 0.34,
      turn: -2,
      colorIndex: 3,
    },
  ];
}

function BlurredArtwork({
  coverImage,
  palette,
  rotation,
  width,
  height,
}: {
  coverImage: ImageSourcePropType;
  palette: string[];
  rotation: Animated.Value;
  width: number;
  height: number;
}) {
  const masses = makeArtworkMasses(width, height);

  return (
    <>
      {masses.map((mass, index) => {
        const rotate = rotation.interpolate({
          inputRange: [0, 1],
          outputRange: ["0deg", `${mass.turn * 360}deg`],
        });
        const massStyle: ViewStyle = {
          left: mass.left,
          top: mass.top,
          width: mass.diameter,
          height: mass.diameter,
          borderRadius: mass.diameter / 2,
          opacity: mass.opacity,
          transform: [{ rotate }],
        };
        const tint = palette[mass.colorIndex % Math.max(1, palette.length)] ?? palette[0];

        return (
          <Animated.View key={`artwork-mass-${index}`} pointerEvents="none" style={[styles.artworkMass, massStyle]}>
            <Image
              source={coverImage}
              resizeMode="cover"
              blurRadius={ARTWORK_BLUR_RADIUS}
              fadeDuration={0}
              style={styles.artworkImage}
            />
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint, opacity: 0.14 }]} />
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#000", opacity: 0.12 }]} />
          </Animated.View>
        );
      })}
    </>
  );
}

function PlayerFluidBackgroundImpl({ palette, baseColor, coverImage, isPlaying = true }: PlayerFluidBackgroundProps) {
  const { width, height } = useWindowDimensions();
  const transition = useRef(new Animated.Value(1)).current;
  const rotation = useRef(new Animated.Value(0)).current;
  const currentRef = useRef<ArtworkLayer>({ key: layerKey(palette, baseColor, coverImage), palette, baseColor, coverImage });
  const [previousLayer, setPreviousLayer] = useState<ArtworkLayer | null>(null);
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
    const nextKey = layerKey(palette, baseColor, coverImage);
    const current = currentRef.current;
    if (current.key === nextKey) return;
    currentRef.current = { key: nextKey, palette, baseColor, coverImage };
    setPreviousLayer(current);
    transition.stopAnimation();
    if (reduceMotion) {
      transition.setValue(1);
      setPreviousLayer(null);
      return;
    }
    transition.setValue(0);
    Animated.timing(transition, {
      toValue: 1,
      duration: TRANSITION_DURATION,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setPreviousLayer(null);
    });
  }, [baseColor, coverImage, palette, reduceMotion, transition]);

  useEffect(() => {
    if (reduceMotion) {
      rotation.setValue(0.5);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: isPlaying ? ARTWORK_ROTATION_DURATION : ARTWORK_ROTATION_DURATION * 1.6,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [isPlaying, reduceMotion, rotation]);

  const previousOpacity = transition.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const fieldStyle = {
    x: -OVERSCAN_X,
    y: -OVERSCAN_Y,
    width: width + OVERSCAN_X * 2,
    height: height + OVERSCAN_Y * 2,
  };

  const renderLayer = (layer: ArtworkLayer): ReactNode => (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: layer.baseColor }]} />
      {layer.coverImage ? (
        <BlurredArtwork coverImage={layer.coverImage} palette={layer.palette} rotation={rotation} width={width} height={height} />
      ) : (
        <FluidColorField
          {...fieldStyle}
          palette={layer.palette}
          baseColor={layer.baseColor}
          layerId={`fluid-fallback-${layer.key}`}
          reduceMotion={reduceMotion}
          isPlaying={isPlaying}
          quality="low"
        />
      )}
    </View>
  );

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.background]}>
      {previousLayer ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: previousOpacity }]}>
          {renderLayer(previousLayer)}
        </Animated.View>
      ) : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: transition }]}>
        {renderLayer({ key: "active", palette, baseColor, coverImage })}
      </Animated.View>
    </View>
  );
}

export const PlayerFluidBackground = memo(PlayerFluidBackgroundImpl);

const styles = StyleSheet.create({
  background: { overflow: "hidden" },
  artworkMass: { position: "absolute", overflow: "hidden" },
  artworkImage: { ...StyleSheet.absoluteFillObject, borderRadius: 10000 },
});
