import { MaterialIcons as NativeMaterialIcons } from "@expo/vector-icons";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ElementRef } from "react";
import { Pressable, StyleSheet, Text as NativeText, View, type LayoutChangeEvent } from "react-native";
import ReanimatedAnimated, { cancelAnimation, Easing as ReanimatedEasing, scrollTo, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming } from "react-native-reanimated";
import { getActiveLyricIndex, type LyricsLine, type LyricsResult } from "@/lib/lyrics";
import { getLyricsCenteredScrollOffset, getLyricsEdgePadding, getLyricsScrollTarget, LYRICS_COMPACT_ROW_HEIGHT } from "@/lib/lyrics-cascade";
import { getLyricsBottomPadding, getLyricsTransitionDuration } from "@/lib/lyrics-motion";

export type PlayerLyricsProps = {
  result: LyricsResult | null;
  loading: boolean;
  /** Timestamped line index derived from the native playback clock. */
  activeIndex: number;
  accentColor: string;
  compact?: boolean;
  error?: string;
  onRetry?: () => void;
  onSeek?: (time: number) => void;
  dpiScale?: number;
};

type ActiveLyricsPanelProps = Omit<PlayerLyricsProps, "activeIndex"> & {
  currentTime: number;
};
type LineLayout = { y: number; height: number };
type LyricScrollView = ElementRef<typeof ReanimatedAnimated.ScrollView>;
const EMPTY_LINES: LyricsLine[] = [];

function DpiScaledText({ dpiScale, style, ...props }: ComponentProps<typeof NativeText> & { dpiScale: number }) {
  const baseStyle = StyleSheet.flatten(style);
  if (!baseStyle || dpiScale === 1) return <NativeText style={style} {...props} />;
  const scaledStyle = { ...baseStyle };
  if (typeof baseStyle.fontSize === "number") scaledStyle.fontSize = baseStyle.fontSize * dpiScale;
  if (typeof baseStyle.lineHeight === "number") scaledStyle.lineHeight = baseStyle.lineHeight * dpiScale;
  if (typeof baseStyle.letterSpacing === "number") scaledStyle.letterSpacing = baseStyle.letterSpacing * dpiScale;
  return <NativeText style={scaledStyle} {...props} />;
}

function DpiScaledIcon({ dpiScale, size = 24, ...props }: ComponentProps<typeof NativeMaterialIcons> & { dpiScale: number }) {
  return <NativeMaterialIcons {...props} size={size * dpiScale} />;
}


type LyricsLineItemProps = {
  line: LyricsLine;
  index: number;
  activeIndex: number;
  syncedMode: boolean;
  compact: boolean;
  onSeek?: (time: number) => void;
  onLayout: (event: LayoutChangeEvent) => void;
  dpiScale: number;
};

const LyricsLineItem = memo(function LyricsLineItem({ line, index, activeIndex, syncedMode, compact, onSeek, onLayout, dpiScale }: LyricsLineItemProps) {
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
      <DpiScaledText dpiScale={dpiScale} textBreakStrategy="simple" style={[styles.line, compact && styles.compactLine]}>{line.text}</DpiScaledText>
    </ReanimatedAnimated.View>
  );
  const lineStyle = [styles.lineButton, compact && styles.compactLineButton];
  return syncedMode && onSeek
    ? <Pressable onLayout={onLayout} onPress={() => onSeek(line.time)} style={lineStyle}>{text}</Pressable>
    : <View onLayout={onLayout} style={lineStyle}>{text}</View>;
});

/** Derive the active LRCLIB cue from the latest native playback position. */
export const ActiveLyricsPanel = memo(function ActiveLyricsPanel({ result, loading, accentColor, compact = false, error, onRetry, onSeek, currentTime }: ActiveLyricsPanelProps) {
  const lines = result?.lines ?? EMPTY_LINES;
  const safeTime = Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0;
  const activeIndex = useMemo(() => getActiveLyricIndex(lines, safeTime), [lines, safeTime]);
  return <PlayerLyrics result={result} loading={loading} activeIndex={activeIndex} accentColor={accentColor} compact={compact} error={error} onRetry={onRetry} onSeek={onSeek} />;
});

export const PlayerLyrics = memo(function PlayerLyrics({ result, loading, activeIndex, accentColor, compact = false, error, onRetry, onSeek, dpiScale = 1 }: PlayerLyricsProps) {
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
    // Let the ScrollView do all vertical motion; rows never translate independently.
    const desiredTarget = getLyricsCenteredScrollOffset(lineCenter, viewportHeight.current, maxScroll);
    const allowBackward = lastAutoScrolledIndex.current < 0
      || activeIndex < lastAutoScrolledIndex.current
      || lastCenteredViewportHeight.current !== viewportHeight.current;
    const target = getLyricsScrollTarget(desiredTarget, currentScrollOffset.value, targetScrollOffset.value, maxScroll, allowBackward);
    lastAutoScrolledIndex.current = activeIndex;
    lastCenteredViewportHeight.current = viewportHeight.current;
    lastCenteredLayoutRevision.current = layoutRevision;
    cancelAnimation(targetScrollOffset);
    targetScrollOffset.value = withTiming(target, { duration: scrollTransitionDuration, easing: ReanimatedEasing.out(ReanimatedEasing.cubic) });
  }, [activeIndex, currentScrollOffset, layoutRevision, measuredViewportHeight, result?.syncedText, result?.plainText, result?.synced, syncedMode, scrollTransitionDuration, targetScrollOffset]);

  return (
    <View style={[styles.container, compact && styles.compactContainer]}>
      {!compact && <View style={styles.header}>
        <View>
          <DpiScaledText dpiScale={dpiScale} style={styles.eyebrow}>LETRAS</DpiScaledText>
          <DpiScaledText dpiScale={dpiScale} style={styles.subtitle}>{result?.synced ? "Sincronizadas com a música" : result ? "Letras sem sincronização" : "Letras sincronizadas"}</DpiScaledText>
        </View>
        {result && <DpiScaledText dpiScale={dpiScale} style={[styles.source, { color: accentColor }]}>LRCLIB</DpiScaledText>}
      </View>}
      {loading ? <View style={compact ? styles.compactLoading : styles.emptyState} />
        : !result ? <View style={[styles.emptyState, compact && styles.compactEmptyState]}>{error ? <><DpiScaledIcon dpiScale={dpiScale} name="cloud-off" size={compact ? 26 : 38} color="rgba(255,255,255,0.55)" /><DpiScaledText dpiScale={dpiScale} style={styles.emptyTitle}>Falha na busca das letras</DpiScaledText><DpiScaledText dpiScale={dpiScale} style={styles.emptyText}>{error}</DpiScaledText>{onRetry && <Pressable onPress={onRetry} accessibilityRole="button" style={({ pressed }) => [styles.retryButton, { borderColor: accentColor }, pressed && { opacity: 0.7 }]}><DpiScaledText dpiScale={dpiScale} style={[styles.retryText, { color: accentColor }]}>Tentar novamente</DpiScaledText></Pressable>}</> : <DpiScaledText dpiScale={dpiScale} style={styles.emptyTitle}>Nada por aqui</DpiScaledText>}</View>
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
                  if (index === activeIndex && (!previous || Math.abs(previous.y - y) > 1 || Math.abs(previous.height - height) > 1)) {
                    setLayoutRevision((revision) => revision + 1);
                  }
                };
                return <LyricsLineItem key={`${line.time}-${index}-${line.text}`} line={line} index={index} activeIndex={activeIndex} syncedMode={syncedMode} compact={compact} onSeek={onSeek} onLayout={onLayout} dpiScale={dpiScale} />;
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
