import { MaterialIcons } from "@expo/vector-icons";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import ReanimatedAnimated, { Extrapolation, interpolate, interpolateColor, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { getNextLyricTimestamp, type LyricsResult, type LyricsWord } from "@/lib/lyrics";

export type PlayerLyricsProps = {
  result: LyricsResult | null;
  loading: boolean;
  /** Timestamped line index derived from the native playback clock. */
  activeIndex: number;
  /** UI-thread clock smoothly interpolated between native playback-status events. */
  audioClock: SharedValue<number>;
  accentColor: string;
  compact?: boolean;
  error?: string;
  onRetry?: () => void;
  onSeek?: (time: number) => void;
};

type LineLayout = { y: number; height: number; width: number };

const KaraokeWord = memo(function KaraokeWord({ word, endTime, audioClock }: { word: LyricsWord; endTime: number; audioClock: SharedValue<number> }) {
  const timingStyle = useAnimatedStyle(() => {
    const progress = endTime > word.time
      ? interpolate(audioClock.value, [word.time, endTime], [0, 1], Extrapolation.CLAMP)
      : audioClock.value >= word.time ? 1 : 0;
    return { color: interpolateColor(progress, [0, 1], ["#a394b8", "#fff"]) };
  }, [word.time, endTime]);
  return <ReanimatedAnimated.Text style={[styles.karaokeWord, timingStyle]}>{word.text}</ReanimatedAnimated.Text>;
});

const LineTimeFill = memo(function LineTimeFill({ startTime, endTime, width, color, audioClock }: { startTime: number; endTime: number; width: number; color: string; audioClock: SharedValue<number> }) {
  const fillStyle = useAnimatedStyle(() => ({
    width: width * interpolate(audioClock.value, [startTime, endTime], [0, 1], Extrapolation.CLAMP),
  }), [startTime, endTime, width]);
  return <View pointerEvents="none" style={[styles.lineProgressTrack, { width }]}><ReanimatedAnimated.View style={[styles.lineProgressFill, { backgroundColor: color }, fillStyle]} /></View>;
});

export const PlayerLyrics = memo(function PlayerLyrics({ result, loading, activeIndex, audioClock, accentColor, compact = false, error, onRetry, onSeek }: PlayerLyricsProps) {
  const scrollRef = useRef<ScrollView>(null);
  const lineLayouts = useRef<LineLayout[]>([]);
  const viewportHeight = useRef(0);
  const contentHeight = useRef(0);
  const lastAutoScrolledIndex = useRef(-1);
  const lastCenteredViewportHeight = useRef(0);
  const [measuredViewportHeight, setMeasuredViewportHeight] = useState(0);
  const [layoutRevision, setLayoutRevision] = useState(0);
  const lastCenteredLayoutRevision = useRef(-1);
  const lines = result?.lines ?? [];
  const syncedMode = Boolean(result?.synced);
  const emphasizedIndex = useRef(-1);
  const activeEmphasis = useRef(new Animated.Value(1)).current;
  const activeLineMotion = useRef(new Animated.Value(1)).current;
  const activeLineTranslateY = activeLineMotion.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });
  const activeLineScale = activeLineMotion.interpolate({ inputRange: [0, 1], outputRange: [0.985, 1] });
  const nearbyInactiveOpacity = activeLineMotion.interpolate({ inputRange: [0, 1], outputRange: [0.68, 0.48] });
  const distantInactiveOpacity = activeLineMotion.interpolate({ inputRange: [0, 1], outputRange: [0.52, 0.32] });

  useLayoutEffect(() => {
    lastAutoScrolledIndex.current = -1;
    lastCenteredViewportHeight.current = 0;
    lastCenteredLayoutRevision.current = -1;
    emphasizedIndex.current = -1;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [result?.syncedText, result?.plainText, result?.synced]);

  useEffect(() => {
    if (activeIndex < 0 || !syncedMode) return;
    const layout = lineLayouts.current[activeIndex];
    if (!layout || viewportHeight.current <= 0) return;
    if (activeIndex === lastAutoScrolledIndex.current
      && lastCenteredViewportHeight.current === viewportHeight.current
      && lastCenteredLayoutRevision.current === layoutRevision) return;
    const lineCenter = layout.y + layout.height / 2;
    const maxScroll = Math.max(0, contentHeight.current - viewportHeight.current);
    const target = Math.min(maxScroll, Math.max(0, lineCenter - viewportHeight.current / 2));
    lastAutoScrolledIndex.current = activeIndex;
    lastCenteredViewportHeight.current = viewportHeight.current;
    lastCenteredLayoutRevision.current = layoutRevision;
    scrollRef.current?.scrollTo({ y: target, animated: true });
  }, [activeIndex, layoutRevision, measuredViewportHeight, result?.syncedText, result?.plainText, result?.synced, syncedMode]);

  useLayoutEffect(() => {
    if (emphasizedIndex.current === activeIndex) return;
    emphasizedIndex.current = activeIndex;
    activeEmphasis.stopAnimation();
    activeLineMotion.stopAnimation();
    activeEmphasis.setValue(0.78);
    activeLineMotion.setValue(0);
    Animated.parallel([
      Animated.timing(activeEmphasis, { toValue: 1, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(activeLineMotion, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [activeEmphasis, activeIndex, activeLineMotion, result?.syncedText, result?.plainText, result?.synced]);

  return (
    <View style={[styles.container, compact && styles.compactContainer]}>
      {!compact && <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>LETRAS</Text>
          <Text style={styles.subtitle}>{result?.synced ? "Sincronizadas com a música" : result ? "Letras sem sincronização" : "Letras sincronizadas"}</Text>
        </View>
        {result && <Text style={[styles.source, { color: accentColor }]}>LRCLIB</Text>}
      </View>}
      {loading ? <View style={compact ? styles.compactLoading : styles.emptyState} />
        : !result ? <View style={[styles.emptyState, compact && styles.compactEmptyState]}>{error ? <><MaterialIcons name="cloud-off" size={compact ? 26 : 38} color="rgba(255,255,255,0.55)" /><Text style={styles.emptyTitle}>Falha na busca das letras</Text><Text style={styles.emptyText}>{error}</Text>{onRetry && <Pressable onPress={onRetry} accessibilityRole="button" style={({ pressed }) => [styles.retryButton, { borderColor: accentColor }, pressed && { opacity: 0.7 }]}><Text style={[styles.retryText, { color: accentColor }]}>Tentar novamente</Text></Pressable>}</> : <Text style={styles.emptyTitle}>Nada por aqui</Text>}</View>
          : <ScrollView
              ref={scrollRef}
              showsVerticalScrollIndicator={false}
              onLayout={(event) => { const height = event.nativeEvent.layout.height; viewportHeight.current = height; setMeasuredViewportHeight((current) => Math.abs(current - height) < 1 ? current : height); }}
              onContentSizeChange={(_, height) => {
                if (Math.abs(contentHeight.current - height) < 1) return;
                contentHeight.current = height;
                setLayoutRevision((revision) => revision + 1);
              }}
              contentContainerStyle={[styles.lines, compact && styles.compactLines]}
            >
              {lines.map((line, index) => {
                const isActive = syncedMode && index === activeIndex;
                const distanceFromActive = activeIndex < 0 ? Number.POSITIVE_INFINITY : Math.abs(index - activeIndex);
                const inactiveOpacity = distanceFromActive === 1 ? nearbyInactiveOpacity : distantInactiveOpacity;
                const nextLineTime = isActive ? getNextLyricTimestamp(lines, index) : null;
                const measuredLine = lineLayouts.current[index];
                const hasWordTiming = Boolean(line.words && line.words.length > 1);
                const lineContent = <Animated.Text
                  textBreakStrategy="simple"
                  style={[
                    styles.line,
                    isActive && styles.activeLine,
                    !syncedMode && { color: "rgba(255,255,255,0.82)" },
                    { opacity: isActive ? activeEmphasis : !syncedMode ? 0.82 : activeIndex < 0 ? 0.38 : inactiveOpacity },
                    isActive && {
                      color: "#fff",
                      textShadowColor: "rgba(168,85,247,0.42)",
                      textShadowOffset: { width: 0, height: 0 },
                      textShadowRadius: 8,
                      transform: [{ translateY: activeLineTranslateY }, { scale: activeLineScale }],
                    },
                  ]}
                >{isActive && hasWordTiming
                  ? line.words!.map((word, wordIndex) => {
                    const endTime = line.words![wordIndex + 1]?.time ?? nextLineTime ?? word.time;
                    return <KaraokeWord key={`${word.time}-${wordIndex}`} word={word} endTime={endTime} audioClock={audioClock} />;
                  })
                  : line.text}</Animated.Text>;
                const lineStyle = [styles.lineButton, compact && styles.compactLineButton];
                const onLayout = (event: { nativeEvent: { layout: { y: number; height: number; width: number } } }) => {
                  const { y, height, width } = event.nativeEvent.layout;
                  const previous = lineLayouts.current[index];
                  lineLayouts.current[index] = { y, height, width };
                  if (index === activeIndex && (!previous || Math.abs(previous.y - y) > 1 || Math.abs(previous.height - height) > 1 || Math.abs(previous.width - width) > 1)) {
                    setLayoutRevision((revision) => revision + 1);
                  }
                };
                const lineChildren = <>
                  {lineContent}
                  {isActive && !hasWordTiming && nextLineTime !== null && measuredLine?.width ? <LineTimeFill startTime={line.time} endTime={nextLineTime} width={measuredLine.width} color="#a855f7" audioClock={audioClock} /> : null}
                </>;
                return syncedMode && onSeek
                  ? <Pressable key={`${line.time}-${index}`} onLayout={onLayout} onPress={() => onSeek(line.time)} style={lineStyle}>{lineChildren}</Pressable>
                  : <View key={`${line.time}-${index}`} onLayout={onLayout} style={lineStyle}>{lineChildren}</View>;
              })}
            </ScrollView>}
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, paddingHorizontal: 20, paddingTop: 20 },
  compactContainer: { paddingHorizontal: 12, paddingTop: 0 },
  compactLoading: { flex: 1 },
  compactEmptyState: { flex: 0, alignItems: "flex-start", justifyContent: "flex-start", paddingHorizontal: 4, paddingVertical: 8, gap: 5 },
  retryButton: { marginTop: 5, borderWidth: 1, borderRadius: 15, paddingHorizontal: 13, paddingVertical: 7 },
  retryText: { fontSize: 12, fontWeight: "700" },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, paddingBottom: 8 },
  eyebrow: { color: "rgba(255,255,255,0.76)", fontSize: 11, fontWeight: "800", letterSpacing: 1.7 },
  subtitle: { color: "rgba(255,255,255,0.46)", fontSize: 12, marginTop: 5 },
  source: { fontSize: 9, fontWeight: "800", letterSpacing: 0.7, marginTop: 2 },
  lines: { paddingTop: 14, paddingBottom: 72 },
  compactLines: { paddingTop: 0, paddingBottom: 24 },
  lineButton: { position: "relative", minHeight: 58, justifyContent: "center", paddingVertical: 7 },
  compactLineButton: { minHeight: 68, justifyContent: "center", paddingVertical: 8 },
  line: { color: "rgba(255,255,255,0.38)", fontSize: 21, fontWeight: "700", flexShrink: 1 },
  activeLine: { color: "#fff", fontSize: 26, fontWeight: "800" },
  karaokeWord: { fontWeight: "800" },
  lineProgressTrack: { position: "absolute", left: 0, bottom: 2, height: 2, borderRadius: 2, overflow: "hidden", backgroundColor: "rgba(168,85,247,0.12)" },
  lineProgressFill: { height: "100%", borderRadius: 2, opacity: 0.88 },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, gap: 10 },
  emptyTitle: { color: "#fff", fontSize: 17, fontWeight: "800", textAlign: "center" },
  emptyText: { color: "rgba(255,255,255,0.52)", fontSize: 13, textAlign: "center" },
});
