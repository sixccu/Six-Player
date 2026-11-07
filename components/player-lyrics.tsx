import { MaterialIcons } from "@expo/vector-icons";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ElementRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import ReanimatedAnimated, { cancelAnimation, Easing as ReanimatedEasing, Extrapolation, interpolate, interpolateColor, scrollTo, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { getActiveLyricIndex, getNextLyricTimestamp, type LyricsLine, type LyricsResult, type LyricsWord } from "@/lib/lyrics";
import { getLyricsCascadeDelay, getLyricsCenteredScrollOffset, getLyricsEdgePadding, getLyricsScrollTarget, shouldStartLyricsCascadeEntrance, LYRICS_CASCADE_MAX_DISTANCE, LYRICS_CASCADE_PREPARE_PX, LYRICS_CASCADE_RISE_PX, LYRICS_COMPACT_ROW_HEIGHT } from "@/lib/lyrics-cascade";
import { planLyricsClockTransition, type LyricsClockSample } from "@/lib/lyrics-clock";
import { getLyricsBottomPadding, getLyricsTransitionDuration } from "@/lib/lyrics-motion";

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

type ActiveLyricsPanelProps = Omit<PlayerLyricsProps, "activeIndex"> & {
  trackId: string | null;
  currentTime: number;
  isPlaying: boolean;
  isSeeking: boolean;
  playbackRate: number;
};
type LineLayout = { y: number; height: number };
type LyricScrollView = ElementRef<typeof ReanimatedAnimated.ScrollView>;
const EMPTY_LINES: LyricsLine[] = [];

const KaraokeWord = memo(function KaraokeWord({ word, endTime, audioClock }: { word: LyricsWord; endTime: number; audioClock: SharedValue<number> }) {
  const timingStyle = useAnimatedStyle(() => {
    const progress = endTime > word.time
      ? interpolate(audioClock.value, [word.time, endTime], [0, 1], Extrapolation.CLAMP)
      : audioClock.value >= word.time ? 1 : 0;
    return { color: interpolateColor(progress, [0, 1], ["#a394b8", "#fff"]) };
  }, [word.time, endTime]);
  return <ReanimatedAnimated.Text style={[styles.karaokeWord, timingStyle]}>{word.text}</ReanimatedAnimated.Text>;
});

/** Sweep the existing interval between line timestamps across the text without adding stored word timings. */
const LineSweepText = memo(function LineSweepText({ text, startTime, endTime, audioClock }: { text: string; startTime: number; endTime: number; audioClock: SharedValue<number> }) {
  const segments = text.match(/\S+\s*/g) ?? [text];
  const totalCharacters = Math.max(1, text.length);
  let consumedCharacters = 0;
  return <>{segments.map((segment, index) => {
    const segmentStart = startTime + ((consumedCharacters / totalCharacters) * (endTime - startTime));
    consumedCharacters += segment.length;
    const segmentEnd = startTime + ((consumedCharacters / totalCharacters) * (endTime - startTime));
    return <KaraokeWord key={`${index}-${segment}`} word={{ time: segmentStart, text: segment }} endTime={segmentEnd} audioClock={audioClock} />;
  })}</>;
});

type LyricsLineItemProps = {
  line: LyricsLine;
  index: number;
  activeIndex: number;
  syncedMode: boolean;
  compact: boolean;
  audioClock: SharedValue<number>;
  nextLineTime: number | null;
  onSeek?: (time: number) => void;
  onLayout: (event: LayoutChangeEvent) => void;
};

const LyricsLineItem = memo(function LyricsLineItem({ line, index, activeIndex, syncedMode, compact, audioClock, nextLineTime, onSeek, onLayout }: LyricsLineItemProps) {
  const opacity = useRef(new Animated.Value(0.22)).current;
  const translateY = useRef(new Animated.Value(0)).current;
  const previousActiveIndex = useRef<number | null>(null);
  const wasUpcoming = useRef(false);
  const isActive = syncedMode && index === activeIndex;
  const distance = activeIndex < 0 ? Number.POSITIVE_INFINITY : Math.abs(index - activeIndex);
  const targetOpacity = !syncedMode ? 0.82 : activeIndex < 0 ? 0.38 : isActive ? 1 : distance === 1 ? 0.48 : distance === 2 ? 0.34 : 0.22;
  // Replay the delayed entrance for every new active line, not only when the panel mounts.
  const staggerDelay = syncedMode ? getLyricsCascadeDelay(index, activeIndex) : 0;
  const isUpcoming = syncedMode && activeIndex >= 0 && index > activeIndex && index <= activeIndex + LYRICS_CASCADE_MAX_DISTANCE;
  const shouldAnimate = isActive || (syncedMode && distance <= LYRICS_CASCADE_MAX_DISTANCE);
  const hasWordTiming = Boolean(line.words && line.words.length > 1);
  const transitionDuration = getLyricsTransitionDuration(index);

  useEffect(() => {
    opacity.stopAnimation();
    if (!shouldAnimate) {
      opacity.setValue(targetOpacity);
      return undefined;
    }
    Animated.timing(opacity, {
      toValue: targetOpacity,
      duration: transitionDuration,
      delay: staggerDelay,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start();
    return undefined;
  }, [isActive, opacity, shouldAnimate, staggerDelay, targetOpacity, transitionDuration]);

  useEffect(() => {
    const enteringUpcoming = shouldStartLyricsCascadeEntrance(previousActiveIndex.current, activeIndex, wasUpcoming.current, isUpcoming);
    previousActiveIndex.current = activeIndex;
    wasUpcoming.current = isUpcoming;
    if (!syncedMode || activeIndex < 0) {
      translateY.stopAnimation();
      translateY.setValue(0);
      wasUpcoming.current = false;
      return;
    }
    // Keep a row's in-flight entrance running as it moves through the cascade window.
    // Re-preparing it on every active-index change was the source of the downward jump.
    if (isUpcoming && !enteringUpcoming) return;

    translateY.stopAnimation();
    if (enteringUpcoming) {
      translateY.setValue(LYRICS_CASCADE_PREPARE_PX);
      Animated.timing(translateY, {
        toValue: 0,
        duration: transitionDuration,
        delay: staggerDelay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else if (isActive) {
      Animated.timing(translateY, {
        toValue: -LYRICS_CASCADE_RISE_PX,
        duration: transitionDuration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }, [activeIndex, isActive, isUpcoming, staggerDelay, syncedMode, translateY, transitionDuration]);

  useEffect(() => () => {
    opacity.stopAnimation();
    translateY.stopAnimation();
  }, [opacity, translateY]);

  const text = (
    <Animated.View style={[styles.lineMotion, { opacity, transform: [{ translateY }] }]}>
      <Animated.Text textBreakStrategy="simple" style={[styles.line, compact && styles.compactLine, isActive && !hasWordTiming && nextLineTime === null && { color: "#a394b8" }]}>
        {isActive && hasWordTiming
          ? line.words!.map((word, wordIndex) => {
            const endTime = line.words![wordIndex + 1]?.time ?? nextLineTime ?? word.time;
            return <KaraokeWord key={`${word.time}-${wordIndex}`} word={word} endTime={endTime} audioClock={audioClock} />;
          })
          : isActive && nextLineTime !== null
            ? <LineSweepText text={line.text} startTime={line.time} endTime={nextLineTime} audioClock={audioClock} />
            : line.text}
      </Animated.Text>
    </Animated.View>
  );
  const lineStyle = [styles.lineButton, compact && styles.compactLineButton];
  return syncedMode && onSeek
    ? <Pressable onLayout={onLayout} onPress={() => onSeek(line.time)} style={lineStyle}>{text}</Pressable>
    : <View onLayout={onLayout} style={lineStyle}>{text}</View>;
});

/** This panel is mounted only while Lyrics is open; it owns the awake lock and audio-clock driver. */
export const ActiveLyricsPanel = memo(function ActiveLyricsPanel({ result, loading, audioClock, accentColor, compact = false, error, onRetry, onSeek, trackId, currentTime, isPlaying, isSeeking, playbackRate }: ActiveLyricsPanelProps) {
  const previousSample = useRef<LyricsClockSample | null>(null);
  const lines = result?.lines ?? EMPTY_LINES;
  const safeTime = Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0;
  const activeIndex = useMemo(() => getActiveLyricIndex(lines, safeTime), [lines, safeTime]);

  useEffect(() => {
    const transition = planLyricsClockTransition(
      previousSample.current,
      { trackId, time: safeTime, wallTime: Date.now() },
      isPlaying,
      isSeeking,
      playbackRate,
    );
    cancelAnimation(audioClock);
    audioClock.value = transition.shouldAnimate
      ? withTiming(safeTime, { duration: transition.durationMs, easing: ReanimatedEasing.linear })
      : safeTime;
    previousSample.current = transition.sample;
  }, [audioClock, isPlaying, isSeeking, playbackRate, safeTime, trackId]);

  useEffect(() => () => {
    cancelAnimation(audioClock);
    previousSample.current = null;
  }, [audioClock]);

  return <PlayerLyrics result={result} loading={loading} activeIndex={activeIndex} audioClock={audioClock} accentColor={accentColor} compact={compact} error={error} onRetry={onRetry} onSeek={onSeek} />;
});

export const PlayerLyrics = memo(function PlayerLyrics({ result, loading, activeIndex, audioClock, accentColor, compact = false, error, onRetry, onSeek }: PlayerLyricsProps) {
  const scrollRef = useAnimatedRef<LyricScrollView>();
  const targetScrollOffset = useSharedValue(0);
  const currentScrollOffset = useSharedValue(0);
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => { currentScrollOffset.value = event.contentOffset.y; },
    onBeginDrag: () => {
      cancelAnimation(targetScrollOffset);
      targetScrollOffset.value = currentScrollOffset.value;
    },
  });
  useDerivedValue(() => {
    scrollTo(scrollRef, 0, targetScrollOffset.value, false);
  });
  const lineLayouts = useRef<LineLayout[]>([]);
  const viewportHeight = useRef(0);
  const contentHeight = useRef(0);
  const lastAutoScrolledIndex = useRef(-1);
  const lastCenteredViewportHeight = useRef(0);
  const [measuredViewportHeight, setMeasuredViewportHeight] = useState(0);
  const [layoutRevision, setLayoutRevision] = useState(0);
  const lastCenteredLayoutRevision = useRef(-1);
  const lines = result?.lines ?? EMPTY_LINES;
  const syncedMode = Boolean(result?.synced);
  const compactEdgePadding = useMemo(() => getLyricsEdgePadding(measuredViewportHeight), [measuredViewportHeight]);
  const scrollTransitionDuration = getLyricsTransitionDuration(activeIndex);

  useLayoutEffect(() => {
    lineLayouts.current = [];
    contentHeight.current = 0;
    lastAutoScrolledIndex.current = -1;
    lastCenteredViewportHeight.current = 0;
    lastCenteredLayoutRevision.current = -1;
    targetScrollOffset.value = 0;
    currentScrollOffset.value = 0;
  }, [currentScrollOffset, result?.syncedText, result?.plainText, result?.synced, targetScrollOffset]);

  useLayoutEffect(() => {
    if (activeIndex < 0 || !syncedMode) return;
    const layout = lineLayouts.current[activeIndex];
    if (!layout || viewportHeight.current <= 0) return;
    if (activeIndex === lastAutoScrolledIndex.current
      && lastCenteredViewportHeight.current === viewportHeight.current
      && lastCenteredLayoutRevision.current === layoutRevision) return;
    const lineCenter = layout.y + layout.height / 2;
    const maxScroll = Math.max(0, contentHeight.current - viewportHeight.current);
    // Center the translated row itself, not its untransformed layout box.
    const desiredTarget = getLyricsCenteredScrollOffset(lineCenter, viewportHeight.current, maxScroll);
    const allowBackward = lastAutoScrolledIndex.current < 0
      || activeIndex < lastAutoScrolledIndex.current
      || lastCenteredViewportHeight.current !== viewportHeight.current;
    const target = getLyricsScrollTarget(desiredTarget, currentScrollOffset.value, targetScrollOffset.value, maxScroll, allowBackward);
    lastAutoScrolledIndex.current = activeIndex;
    lastCenteredViewportHeight.current = viewportHeight.current;
    lastCenteredLayoutRevision.current = layoutRevision;
    cancelAnimation(targetScrollOffset);
    targetScrollOffset.value = withTiming(target, { duration: scrollTransitionDuration, easing: ReanimatedEasing.inOut(ReanimatedEasing.cubic) });
  }, [activeIndex, currentScrollOffset, layoutRevision, measuredViewportHeight, result?.syncedText, result?.plainText, result?.synced, syncedMode, scrollTransitionDuration, targetScrollOffset]);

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
          : <ReanimatedAnimated.ScrollView
              ref={scrollRef}
              onScroll={scrollHandler}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              removeClippedSubviews={false}
              onLayout={(event) => { const height = event.nativeEvent.layout.height; viewportHeight.current = height; setMeasuredViewportHeight((current) => Math.abs(current - height) < 1 ? current : height); }}
              onContentSizeChange={(_, height) => {
                if (Math.abs(contentHeight.current - height) < 1) return;
                contentHeight.current = height;
                setLayoutRevision((revision) => revision + 1);
              }}
              contentContainerStyle={[styles.lines, compact && styles.compactLines, compact && compactEdgePadding, !compact && { paddingBottom: getLyricsBottomPadding(measuredViewportHeight, 88) }]}
            >
              {lines.map((line, index) => {
                const isActive = syncedMode && index === activeIndex;
                const nextLineTime = isActive ? getNextLyricTimestamp(lines, index) : null;
                const onLayout = (event: LayoutChangeEvent) => {
                  const { y, height } = event.nativeEvent.layout;
                  const previous = lineLayouts.current[index];
                  lineLayouts.current[index] = { y, height };
                  if (index === activeIndex && (!previous || Math.abs(previous.y - y) > 1 || Math.abs(previous.height - height) > 1)) {
                    setLayoutRevision((revision) => revision + 1);
                  }
                };
                return <LyricsLineItem key={`${line.time}-${index}-${line.text}`} line={line} index={index} activeIndex={activeIndex} syncedMode={syncedMode} compact={compact} audioClock={audioClock} nextLineTime={nextLineTime} onSeek={onSeek} onLayout={onLayout} />;
              })}
            </ReanimatedAnimated.ScrollView>}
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
  lines: { paddingTop: 16, paddingBottom: 88, width: "100%", alignItems: "stretch" },
  compactLines: { paddingTop: 8, paddingBottom: 40 },
  lineButton: { width: "100%", alignSelf: "stretch", minHeight: 88, justifyContent: "center", paddingVertical: 16, overflow: "visible" },
  compactLineButton: { minHeight: LYRICS_COMPACT_ROW_HEIGHT },
  lineMotion: { width: "100%", alignSelf: "stretch", overflow: "visible" },
  line: { color: "#fff", width: "100%", fontSize: 22, lineHeight: 32, fontWeight: "700", textAlign: "left", flexShrink: 1, includeFontPadding: false },
  compactLine: { fontSize: 25, lineHeight: 35 },
  karaokeWord: { fontWeight: "700" },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, gap: 10 },
  emptyTitle: { color: "#fff", fontSize: 17, fontWeight: "800", textAlign: "center" },
  emptyText: { color: "rgba(255,255,255,0.52)", fontSize: 13, textAlign: "center" },
});
