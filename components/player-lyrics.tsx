import { MaterialIcons as NativeMaterialIcons } from "@expo/vector-icons";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ElementRef } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text as NativeText, View, type LayoutChangeEvent } from "react-native";
import ReanimatedAnimated, {
  cancelAnimation,
  Easing as ReanimatedEasing,
  runOnJS,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { getActiveLyricIndex, getLyricKaraokeSegments, type LyricsLine, type LyricsResult, type LyricKaraokeSegment } from "@/lib/lyrics";
import { getLyricsCenteredScrollOffset, getLyricsEdgePadding, getLyricsScrollTarget, LYRICS_COMPACT_ROW_HEIGHT } from "@/lib/lyrics-cascade";
import {
  getLyricsBottomPadding,
  getLyricsCascadeDelay,
  getLyricsCascadeRise,
  getLyricsTransitionDuration,
  LYRICS_CASCADE_DURATION_MS,
  shouldAnimateLyricsScroll,
} from "@/lib/lyrics-motion";

export type PlayerLyricsProps = {
  result: LyricsResult | null;
  loading: boolean;
  /** Timestamped line index derived from the native playback clock. */
  activeIndex: number;
  /** Current position reported by the audio player; no independent lyric timer is used. */
  currentTime?: number;
  accentColor: string;
  compact?: boolean;
  error?: string;
  onRetry?: () => void;
  onSeek?: (time: number) => void;
  onInteraction?: () => void;
  dpiScale?: number;
  compactInsetLeft?: number;
  clipTop?: number;
  clipBottom?: number;
  stableViewportHeight?: number;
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

function KaraokeText({ segments, dpiScale, style }: { segments: LyricKaraokeSegment[]; dpiScale: number; style: ComponentProps<typeof NativeText>["style"] }) {
  const runs = segments.flatMap((segment) => {
    const characters = Array.from(segment.text);
    const filledCount = Math.max(0, Math.min(characters.length, Math.floor(characters.length * segment.progress)));
    const filled = characters.slice(0, filledCount).join("");
    const unfilled = characters.slice(filledCount).join("");
    return [
      ...(filled ? [{ text: filled, filled: true }] : []),
      ...(unfilled ? [{ text: unfilled, filled: false }] : []),
    ];
  });
  return <DpiScaledText dpiScale={dpiScale} textBreakStrategy="simple" style={style}>
    {runs.map((run, index) => <NativeText key={`${index}-${run.filled ? "filled" : "waiting"}`} style={{ color: run.filled ? "#FFFFFF" : "rgba(255,255,255,0.48)" }}>{run.text}</NativeText>)}
  </DpiScaledText>;
}

type LyricsLineItemProps = {
  line: LyricsLine;
  index: number;
  activeIndex: number;
  karaokeSegments: LyricKaraokeSegment[];
  syncedMode: boolean;
  compact: boolean;
  onSeek?: (time: number) => void;
  onInteraction?: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
  dpiScale: number;
};

function lyricVisualLane(index: number, activeIndex: number, syncedMode: boolean) {
  if (!syncedMode) return "plain";
  if (activeIndex < 0) return "idle";
  const distance = Math.abs(index - activeIndex);
  return distance === 0 ? "active" : distance === 1 ? "near" : distance === 2 ? "mid" : "far";
}

function sameKaraokeSegments(first: LyricKaraokeSegment[], second: LyricKaraokeSegment[]) {
  return first.length === second.length && first.every((segment, index) => segment.text === second[index]?.text && segment.progress === second[index]?.progress);
}

const LyricsLineItem = memo(function LyricsLineItem({ line, index, activeIndex, karaokeSegments, syncedMode, compact, onSeek, onInteraction, onLayout, dpiScale }: LyricsLineItemProps) {
  const isActive = syncedMode && index === activeIndex;
  const distance = activeIndex < 0 ? Number.POSITIVE_INFINITY : Math.abs(index - activeIndex);
  const targetOpacity = !syncedMode ? 0.82 : activeIndex < 0 ? 0.38 : isActive ? 1 : distance === 1 ? 0.55 : distance === 2 ? 0.38 : 0.24;
  // A cascata continua vertical e atrasada, mas a linha ativa não dá zoom.
  const targetScale = 1;
  const opacity = useSharedValue(targetOpacity);
  const scale = useSharedValue(targetScale);
  const verticalOffset = useSharedValue(0);
  const opacityStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: verticalOffset.value }, { scale: scale.value }],
  }));

  useEffect(() => {
    // Cascata: a linha ativa assenta primeiro; as seguintes sobem 60 ms depois
    // por linha de distância, com um limite para evitar atrasos excessivos.
    const cascadeDelay = activeIndex < 0 ? 0 : getLyricsCascadeDelay(distance);
    const rise = activeIndex < 0 ? 0 : getLyricsCascadeRise(distance);
    cancelAnimation(opacity);
    cancelAnimation(scale);
    cancelAnimation(verticalOffset);
    // Começa deslocada e sobe até a posição final; a linha ativa não se move.
    verticalOffset.value = rise;
    opacity.value = withDelay(cascadeDelay, withTiming(targetOpacity, {
      duration: LYRICS_CASCADE_DURATION_MS,
      easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
    }));
    scale.value = withDelay(cascadeDelay, withTiming(targetScale, {
      duration: LYRICS_CASCADE_DURATION_MS,
      easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
    }));
    verticalOffset.value = withDelay(cascadeDelay, withTiming(0, {
      duration: LYRICS_CASCADE_DURATION_MS,
      easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
    }));
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(scale);
      cancelAnimation(verticalOffset);
    };
  }, [activeIndex, distance, index, opacity, scale, targetOpacity, targetScale, verticalOffset]);

  const text = (
    <ReanimatedAnimated.View style={[styles.lineMotion, opacityStyle]}>
      <KaraokeText segments={karaokeSegments} dpiScale={dpiScale} style={[styles.line, compact && styles.compactLine]} />
    </ReanimatedAnimated.View>
  );
  const lineStyle = [styles.lineButton, compact && styles.compactLineButton];
  return syncedMode && onSeek
    ? <Pressable onLayout={onLayout} onPress={() => { onInteraction?.(); onSeek(line.time); }} style={lineStyle}>{text}</Pressable>
    : <View onLayout={onLayout} style={lineStyle}>{text}</View>;
}, (previous, next) => {
  if (previous.line !== next.line || previous.index !== next.index || previous.syncedMode !== next.syncedMode
    || previous.compact !== next.compact || previous.onSeek !== next.onSeek || previous.onInteraction !== next.onInteraction
    || previous.dpiScale !== next.dpiScale) return false;
  const previousLane = lyricVisualLane(previous.index, previous.activeIndex, previous.syncedMode);
  const nextLane = lyricVisualLane(next.index, next.activeIndex, next.syncedMode);
  if (previousLane !== nextLane) return false;
  return previousLane !== "active" || sameKaraokeSegments(previous.karaokeSegments, next.karaokeSegments);
});

/** Derive the active LRCLIB cue from the latest native playback position. */
export const ActiveLyricsPanel = memo(function ActiveLyricsPanel({ result, loading, accentColor, compact = false, error, onRetry, onSeek, onInteraction, currentTime, dpiScale = 1, compactInsetLeft = 0, clipTop, clipBottom, stableViewportHeight }: ActiveLyricsPanelProps) {
  const lines = result?.lines ?? EMPTY_LINES;
  const safeTime = Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0;
  const activeIndex = useMemo(() => getActiveLyricIndex(lines, safeTime), [lines, safeTime]);
  return <PlayerLyrics result={result} loading={loading} activeIndex={activeIndex} currentTime={safeTime} accentColor={accentColor} compact={compact} error={error} onRetry={onRetry} onSeek={onSeek} onInteraction={onInteraction} dpiScale={dpiScale} compactInsetLeft={compactInsetLeft} clipTop={clipTop} clipBottom={clipBottom} stableViewportHeight={stableViewportHeight} />;
});

export const PlayerLyrics = memo(function PlayerLyrics({ result, loading, activeIndex, currentTime = 0, accentColor, compact = false, error, onRetry, onSeek, onInteraction, dpiScale = 1, compactInsetLeft = 0, clipTop = 0, clipBottom = 0, stableViewportHeight }: PlayerLyricsProps) {
  const scrollRef = useAnimatedRef<LyricScrollView>();
  const targetScrollOffset = useSharedValue(0);
  const currentScrollOffset = useSharedValue(0);
  const manualScrollLockedOnUi = useSharedValue(false);
  const lastControlRevealTimestamp = useSharedValue(0);
  useDerivedValue(() => {
    if (!manualScrollLockedOnUi.value) scrollTo(scrollRef, 0, targetScrollOffset.value, false);
  });
  const lineLayouts = useRef<LineLayout[]>([]);
  const layoutHandlers = useRef<((event: LayoutChangeEvent) => void)[]>([]);
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const viewportHeight = useRef(0);
  const contentHeight = useRef(0);
  const lastAutoScrolledIndex = useRef(-1);
  const manualScrollLock = useRef(false);
  const manualScrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCenteredViewportHeight = useRef(0);
  const [measuredViewportHeight, setMeasuredViewportHeight] = useState(0);
  const [layoutRevision, setLayoutRevision] = useState(0);
  const lastCenteredLayoutRevision = useRef(-1);
  const lines = result?.lines ?? EMPTY_LINES;
  const syncedMode = Boolean(result?.synced);
  const compactEdgePadding = useMemo(() => getLyricsEdgePadding(measuredViewportHeight), [measuredViewportHeight]);
  const fixedScrollViewportHeight = compact && Number.isFinite(stableViewportHeight) && (stableViewportHeight ?? 0) > 0 ? stableViewportHeight! : null;
  const scrollTransitionDuration = getLyricsTransitionDuration(activeIndex);
  const finishManualScroll = useCallback(() => {
    if (manualScrollTimer.current) clearTimeout(manualScrollTimer.current);
    manualScrollTimer.current = setTimeout(() => {
      manualScrollLock.current = false;
      manualScrollLockedOnUi.value = false;
      lastAutoScrolledIndex.current = -1;
      manualScrollTimer.current = null;
    }, 3000);
  }, [manualScrollLockedOnUi]);
  const beginManualScroll = useCallback(() => {
    manualScrollLock.current = true;
    manualScrollLockedOnUi.value = true;
    cancelAnimation(targetScrollOffset);
    targetScrollOffset.value = currentScrollOffset.value;
    if (manualScrollTimer.current) clearTimeout(manualScrollTimer.current);
    onInteraction?.();
  }, [currentScrollOffset, manualScrollLockedOnUi, onInteraction, targetScrollOffset]);

  useLayoutEffect(() => {
    lineLayouts.current = [];
    contentHeight.current = 0;
    lastAutoScrolledIndex.current = -1;
    manualScrollLock.current = false;
    manualScrollLockedOnUi.value = false;
    if (manualScrollTimer.current) clearTimeout(manualScrollTimer.current);
    lastCenteredViewportHeight.current = 0;
    lastCenteredLayoutRevision.current = -1;
    targetScrollOffset.value = 0;
    currentScrollOffset.value = 0;
  }, [currentScrollOffset, manualScrollLockedOnUi, result?.syncedText, result?.plainText, result?.synced, targetScrollOffset]);

  useEffect(() => () => {
    if (manualScrollTimer.current) clearTimeout(manualScrollTimer.current);
  }, []);

  useLayoutEffect(() => {
    if (activeIndex < 0 || !syncedMode || manualScrollLock.current) return;
    const layout = lineLayouts.current[activeIndex];
    if (!layout || viewportHeight.current <= 0) return;
    const viewportChanged = lastCenteredViewportHeight.current !== viewportHeight.current;
    if (activeIndex === lastAutoScrolledIndex.current
      && !viewportChanged
      && lastCenteredLayoutRevision.current === layoutRevision) return;
    const lineCenter = layout.y + layout.height / 2;
    const maxScroll = Math.max(0, contentHeight.current - viewportHeight.current);
    // Let the ScrollView do all vertical motion; rows never translate independently.
    const desiredTarget = getLyricsCenteredScrollOffset(lineCenter, viewportHeight.current, maxScroll);
    const allowBackward = lastAutoScrolledIndex.current < 0
      || activeIndex < lastAutoScrolledIndex.current
      || viewportChanged;
    const target = getLyricsScrollTarget(desiredTarget, currentScrollOffset.value, targetScrollOffset.value, maxScroll, allowBackward);
    lastAutoScrolledIndex.current = activeIndex;
    lastCenteredViewportHeight.current = viewportHeight.current;
    lastCenteredLayoutRevision.current = layoutRevision;
    // O mesmo alvo (ou uma diferença menor que 1 dp) não reinicia a animação:
    // era isso que fazia o texto "tremer" ao centralizar.
    if (!shouldAnimateLyricsScroll(targetScrollOffset.value, target)) return;
    cancelAnimation(targetScrollOffset);
    targetScrollOffset.value = withTiming(target, { duration: scrollTransitionDuration, easing: ReanimatedEasing.out(ReanimatedEasing.cubic) });
  }, [activeIndex, currentScrollOffset, layoutRevision, measuredViewportHeight, result?.syncedText, result?.plainText, result?.synced, scrollTransitionDuration, syncedMode, targetScrollOffset]);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      currentScrollOffset.value = event.contentOffset.y;
      const now = Date.now();
      if (manualScrollLockedOnUi.value && onInteraction && now - lastControlRevealTimestamp.value >= 2000) {
        lastControlRevealTimestamp.value = now;
        runOnJS(onInteraction)();
      }
    },
    onBeginDrag: (event) => {
      lastControlRevealTimestamp.value = Date.now();
      runOnJS(beginManualScroll)();
    },
    onEndDrag: () => { runOnJS(finishManualScroll)(); },
    onMomentumEnd: () => { runOnJS(finishManualScroll)(); },
  }, [beginManualScroll, finishManualScroll, lastControlRevealTimestamp, manualScrollLockedOnUi, onInteraction]);

  const linesScrollView = <ReanimatedAnimated.ScrollView
    ref={scrollRef}
    style={fixedScrollViewportHeight === null ? undefined : { position: "absolute", top: -Math.max(0, clipTop), left: 0, right: 0, height: fixedScrollViewportHeight }}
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
      const karaokeSegments = syncedMode && index === activeIndex
        ? getLyricKaraokeSegments(lines, index, currentTime)
        : [{ text: line.text, progress: 0 }];
      const onLayout = layoutHandlers.current[index] ?? (layoutHandlers.current[index] = (event: LayoutChangeEvent) => {
        const { y, height } = event.nativeEvent.layout;
        const previous = lineLayouts.current[index];
        lineLayouts.current[index] = { y, height };
        if (index === activeIndexRef.current && (!previous || Math.abs(previous.y - y) > 1 || Math.abs(previous.height - height) > 1)) {
          setLayoutRevision((revision) => revision + 1);
        }
      });
      return <LyricsLineItem key={`${line.time}-${index}-${line.text}`} line={line} index={index} activeIndex={activeIndex} karaokeSegments={karaokeSegments} syncedMode={syncedMode} compact={compact} onSeek={onSeek} onInteraction={onInteraction} onLayout={onLayout} dpiScale={dpiScale} />;
    })}
  </ReanimatedAnimated.ScrollView>;

  return (
    <View style={[styles.container, compact && styles.compactContainer, compact && { paddingLeft: Math.max(0, compactInsetLeft), paddingRight: 8 }]}>
      {!compact && <View style={styles.header}>
        <View>
          <DpiScaledText dpiScale={dpiScale} style={styles.eyebrow}>LETRAS</DpiScaledText>
          <DpiScaledText dpiScale={dpiScale} style={styles.subtitle}>{result?.synced ? "Sincronizadas com a música" : result ? "Letras sem sincronização" : "Letras sincronizadas"}</DpiScaledText>
        </View>
        {result && <DpiScaledText dpiScale={dpiScale} style={[styles.source, { color: accentColor }]}>LRCLIB</DpiScaledText>}
      </View>}
      {loading ? <View style={[styles.compactLoading, !compact && styles.emptyState]}><ActivityIndicator color={accentColor} /><DpiScaledText dpiScale={dpiScale} style={styles.emptyText}>Buscando letras no LRCLIB…</DpiScaledText></View>
        : !result ? <View style={[styles.emptyState, compact && styles.compactEmptyState]}>{error ? <><DpiScaledIcon dpiScale={dpiScale} name="cloud-off" size={compact ? 26 : 38} color="rgba(255,255,255,0.55)" /><DpiScaledText dpiScale={dpiScale} style={styles.emptyTitle}>Falha na busca das letras</DpiScaledText><DpiScaledText dpiScale={dpiScale} style={styles.emptyText}>{error}</DpiScaledText>{onRetry && <Pressable onPress={onRetry} accessibilityRole="button" style={({ pressed }) => [styles.retryButton, { borderColor: accentColor }, pressed && { opacity: 0.7 }]}><DpiScaledText dpiScale={dpiScale} style={[styles.retryText, { color: accentColor }]}>Tentar novamente</DpiScaledText></Pressable>}</> : <DpiScaledText dpiScale={dpiScale} style={styles.emptyTitle}>Nada por aqui</DpiScaledText>}</View>
          : fixedScrollViewportHeight !== null
            ? <View style={[styles.compactLyricsClipViewport, { marginTop: Math.max(0, clipTop), marginBottom: Math.max(0, clipBottom) }]}>{linesScrollView}</View>
            : linesScrollView}
    </View>
  );
});

const styles = StyleSheet.create({
  // O texto acompanha a margem esquerda do painel e a capa do cabeçalho.
  // Não centralizar aqui evita que a letra pareça desconectada do player.
  container: { flex: 1, minHeight: 0, paddingHorizontal: 22, paddingTop: 20, overflow: "visible" },
  compactContainer: { paddingHorizontal: 8, paddingTop: 0, overflow: "visible" },
  compactLyricsClipViewport: { flex: 1, minHeight: 0, overflow: "hidden" },
  compactLoading: { flex: 1, alignItems: "flex-start", justifyContent: "flex-start", paddingHorizontal: 0, paddingTop: 16, gap: 10 },
  compactEmptyState: { flex: 0, alignItems: "flex-start", justifyContent: "flex-start", paddingHorizontal: 0, paddingVertical: 8, gap: 5 },
  retryButton: { marginTop: 5, borderWidth: 1, borderRadius: 15, paddingHorizontal: 13, paddingVertical: 7 },
  retryText: { fontSize: 12, fontWeight: "700" },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, paddingBottom: 8 },
  eyebrow: { color: "rgba(255,255,255,0.76)", fontSize: 11, fontWeight: "800", letterSpacing: 1.7 },
  subtitle: { color: "rgba(255,255,255,0.46)", fontSize: 12, marginTop: 5 },
  source: { fontSize: 9, fontWeight: "800", letterSpacing: 0.7, marginTop: 2 },
  lines: { paddingTop: 16, paddingBottom: 88, width: "100%", alignItems: "stretch" },
  compactLines: { paddingTop: 8, paddingBottom: 184 },
  lineButton: { width: "100%", alignSelf: "stretch", minHeight: 88, justifyContent: "center", paddingVertical: 16, overflow: "visible" },
  compactLineButton: { minHeight: LYRICS_COMPACT_ROW_HEIGHT },
  lineMotion: { width: "100%", alignSelf: "stretch", overflow: "visible" },
  // O tamanho da fonte e a altura da linha nunca mudam quando a linha fica
  // ativa: só a escala/opacidade animam, então o layout não recalcula e o
  // texto não "treme" ao centralizar.
   line: { color: "#fff", width: "100%", fontSize: 22, lineHeight: 32, fontWeight: "700", textAlign: "left", flexShrink: 1, includeFontPadding: false, paddingHorizontal: 0 },
   compactLine: { fontSize: 25, lineHeight: 35, textAlign: "left" },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, gap: 10 },
  emptyTitle: { color: "#fff", fontSize: 17, fontWeight: "800", textAlign: "center" },
  emptyText: { color: "rgba(255,255,255,0.52)", fontSize: 13, textAlign: "center" },
});
