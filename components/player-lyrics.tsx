import { MaterialIcons } from "@expo/vector-icons";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ElementRef } from "react";
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import ReanimatedAnimated, { cancelAnimation, Easing as ReanimatedEasing, scrollTo, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { getActiveLyricIndex, getNextLyricTimestamp, type LyricsLine, type LyricsResult } from "@/lib/lyrics";
import { getLyricsCenteredScrollOffset, getLyricsEdgePadding, getLyricsInterpolatedScrollOffset, LYRICS_COMPACT_ROW_HEIGHT } from "@/lib/lyrics-cascade";
import { planLyricsClockTransition, type LyricsClockSample } from "@/lib/lyrics-clock";
import { getLyricsBottomPadding } from "@/lib/lyrics-motion";

export type PlayerLyricsProps = {
  result: LyricsResult | null;
  loading: boolean;
  /** Timestamped line index derived from the native playback clock. */
  activeIndex: number;
  /** Native audio time interpolated on the UI thread between playback status events. */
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

type LyricsLineItemProps = {
  line: LyricsLine;
  index: number;
  activeIndex: number;
  syncedMode: boolean;
  compact: boolean;
  onSeek?: (time: number) => void;
  onLayout: (event: LayoutChangeEvent) => void;
};

const LyricsLineItem = memo(function LyricsLineItem({ line, index, activeIndex, syncedMode, compact, onSeek, onLayout }: LyricsLineItemProps) {
  const isActive = syncedMode && index === activeIndex;
  const distance = activeIndex < 0 ? Number.POSITIVE_INFINITY : Math.abs(index - activeIndex);
  const targetOpacity = !syncedMode ? 0.82 : activeIndex < 0 ? 0.38 : isActive ? 1 : distance === 1 ? 0.48 : distance === 2 ? 0.34 : 0.22;
  const opacity = useSharedValue(targetOpacity);
  const opacityStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  useEffect(() => {
    opacity.value = withTiming(targetOpacity, {
      duration: 260,
      easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
    });
    return () => cancelAnimation(opacity);
  }, [opacity, targetOpacity]);

  const text = (
    <ReanimatedAnimated.View style={[styles.lineMotion, opacityStyle]}>
      <Text textBreakStrategy="simple" style={[styles.line, compact && styles.compactLine]}>{line.text}</Text>
    </ReanimatedAnimated.View>
  );
  const lineStyle = [styles.lineButton, compact && styles.compactLineButton];
  return syncedMode && onSeek
    ? <Pressable onLayout={onLayout} onPress={() => onSeek(line.time)} style={lineStyle}>{text}</Pressable>
    : <View onLayout={onLayout} style={lineStyle}>{text}</View>;
});

/** Derive the active cue and smooth the native audio clock for continuous list movement. */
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
  const startScrollOffset = useSharedValue(0);
  const endScrollOffset = useSharedValue(0);
  const startLineTime = useSharedValue(0);
  const endLineTime = useSharedValue(0);
  const isManualScrolling = useSharedValue(false);
  const scrollHandler = useAnimatedScrollHandler({
    onBeginDrag: () => { isManualScrolling.value = true; },
    onEndDrag: () => { isManualScrolling.value = false; },
    onMomentumEnd: () => { isManualScrolling.value = false; },
  });
  useDerivedValue(() => {
    if (isManualScrolling.value) return;
    const offset = getLyricsInterpolatedScrollOffset(
      startScrollOffset.value,
      endScrollOffset.value,
      startLineTime.value,
      endLineTime.value,
      audioClock.value,
    );
    scrollTo(scrollRef, 0, offset, false);
  });
  const lineLayouts = useRef<LineLayout[]>([]);
  const viewportHeight = useRef(0);
  const contentHeight = useRef(0);
  const [measuredViewportHeight, setMeasuredViewportHeight] = useState(0);
  const [layoutRevision, setLayoutRevision] = useState(0);
  const lines = result?.lines ?? EMPTY_LINES;
  const syncedMode = Boolean(result?.synced);
  const nextLineTime = activeIndex >= 0 && syncedMode ? getNextLyricTimestamp(lines, activeIndex) : null;
  const nextLineIndex = nextLineTime === null ? -1 : lines.findIndex((line, index) => index > activeIndex && line.time === nextLineTime);
  const compactEdgePadding = useMemo(() => getLyricsEdgePadding(measuredViewportHeight), [measuredViewportHeight]);

  useLayoutEffect(() => {
    lineLayouts.current = [];
    contentHeight.current = 0;
    startScrollOffset.value = 0;
    endScrollOffset.value = 0;
    startLineTime.value = 0;
    endLineTime.value = 0;
    isManualScrolling.value = false;
  }, [endLineTime, endScrollOffset, isManualScrolling, result?.syncedText, result?.plainText, result?.synced, startLineTime, startScrollOffset]);

  useLayoutEffect(() => {
    if (activeIndex < 0 || !syncedMode) {
      startScrollOffset.value = 0;
      endScrollOffset.value = 0;
      startLineTime.value = 0;
      endLineTime.value = 0;
      return;
    }
    const layout = lineLayouts.current[activeIndex];
    if (!layout || viewportHeight.current <= 0) return;
    const maxScroll = Math.max(0, contentHeight.current - viewportHeight.current);
    const activeCenter = layout.y + layout.height / 2;
    const nextLayout = nextLineIndex >= 0 ? lineLayouts.current[nextLineIndex] : undefined;
    const nextCenter = nextLayout ? nextLayout.y + nextLayout.height / 2 : activeCenter;
    startScrollOffset.value = getLyricsCenteredScrollOffset(activeCenter, viewportHeight.current, maxScroll);
    endScrollOffset.value = getLyricsCenteredScrollOffset(nextCenter, viewportHeight.current, maxScroll);
    startLineTime.value = lines[activeIndex].time;
    endLineTime.value = nextLineTime ?? lines[activeIndex].time;
  }, [activeIndex, layoutRevision, measuredViewportHeight, nextLineIndex, nextLineTime, result?.syncedText, result?.plainText, result?.synced, startLineTime, endLineTime, startScrollOffset, endScrollOffset, syncedMode, lines]);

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
                const onLayout = (event: LayoutChangeEvent) => {
                  const { y, height } = event.nativeEvent.layout;
                  const previous = lineLayouts.current[index];
                  lineLayouts.current[index] = { y, height };
                  if ((index === activeIndex || index === nextLineIndex) && (!previous || Math.abs(previous.y - y) > 1 || Math.abs(previous.height - height) > 1)) {
                    setLayoutRevision((revision) => revision + 1);
                  }
                };
                return <LyricsLineItem key={`${line.time}-${index}-${line.text}`} line={line} index={index} activeIndex={activeIndex} syncedMode={syncedMode} compact={compact} onSeek={onSeek} onLayout={onLayout} />;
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
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, gap: 10 },
  emptyTitle: { color: "#fff", fontSize: 17, fontWeight: "800", textAlign: "center" },
  emptyText: { color: "rgba(255,255,255,0.52)", fontSize: 13, textAlign: "center" },
});
