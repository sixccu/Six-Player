import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

type MarqueeTitleProps = {
  text: string;
  width: number;
  color: string;
  fontSize: number;
  lineHeight: number;
  dpiScale: number;
  align?: "left" | "center";
};

const COPY_GAP = 40;

/** Keeps short titles centered and scrolls long titles continuously from right to left. */
export function MarqueeTitle({ text, width, color, fontSize, lineHeight, dpiScale, align = "center" }: MarqueeTitleProps) {
  const [viewportWidth, setViewportWidth] = useState(0);
  const [measuredTextWidth, setMeasuredTextWidth] = useState(0);
  const translateX = useRef(new Animated.Value(0)).current;
  const textWidth = Math.max(measuredTextWidth, 0);
  const needsMarquee = textWidth > viewportWidth + 2;

  useEffect(() => {
    setMeasuredTextWidth(0);
    translateX.stopAnimation();
    translateX.setValue(0);
  }, [text, translateX]);

  useEffect(() => {
    translateX.stopAnimation();
    translateX.setValue(0);
    if (!needsMarquee) return undefined;

    const distance = textWidth + COPY_GAP;
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(900),
      Animated.timing(translateX, {
        toValue: -distance,
        duration: Math.max(3600, distance * 32),
        easing: Easing.linear,
        useNativeDriver: true,
      }),
      Animated.delay(450),
    ]));
    loop.start();
    return () => {
      loop.stop();
      translateX.stopAnimation();
    };
  }, [needsMarquee, textWidth, translateX]);

  const textStyle = { color, fontSize: fontSize * dpiScale, lineHeight: lineHeight * dpiScale };
  const updateTextWidth = (measured: number) => {
    if (measured > 0) setMeasuredTextWidth((current) => Math.abs(current - measured) > 1 ? measured : current);
  };

  return (
    <View
      onLayout={(event) => {
        const measured = event.nativeEvent.layout.width;
        if (measured > 0) setViewportWidth((current) => Math.abs(current - measured) > 1 ? measured : current);
      }}
      style={[styles.viewport, { width }]}
      accessibilityLabel={text}
    >
      <Animated.View style={[styles.track, needsMarquee ? { transform: [{ translateX }] } : [styles.centeredTrack, align === "left" && styles.leftTrack]]}>
        <Text
          key={text}
          onLayout={(event) => updateTextWidth(event.nativeEvent.layout.width)}
          onTextLayout={(event) => updateTextWidth(event.nativeEvent.lines[0]?.width ?? 0)}
          numberOfLines={1}
          ellipsizeMode="clip"
          style={[styles.text, textStyle, textWidth > 0 && { width: textWidth }]}
        >
          {text}
        </Text>
        {needsMarquee && (
          <>
            <View style={{ width: COPY_GAP }} />
            <Text numberOfLines={1} ellipsizeMode="clip" accessible={false} style={[styles.text, textStyle, { width: textWidth }]}>
              {text}
            </Text>
          </>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: { overflow: "hidden", alignSelf: "center" },
  track: { flexDirection: "row", alignSelf: "flex-start" },
  centeredTrack: { width: "100%", justifyContent: "center" },
  leftTrack: { justifyContent: "flex-start" },
  text: { flexShrink: 0, includeFontPadding: false, fontWeight: "800" },
});
