import { MaterialIcons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { getActiveLyricIndex, parsePlainLyrics, type LyricsResult } from "@/lib/lyrics";

export type PlayerLyricsProps = {
  result: LyricsResult | null;
  loading: boolean;
  /** Native player clock in seconds. This is the only source used for timed lyrics. */
  currentTime: number;
  accentColor: string;
  compact?: boolean;
  error?: string;
  onRetry?: () => void;
  onSeek?: (time: number) => void;
};

type LineLayout = { y: number; height: number };

export function PlayerLyrics({ result, loading, currentTime, accentColor, compact = false, error, onRetry, onSeek }: PlayerLyricsProps) {
  const scrollRef = useRef<ScrollView>(null);
  const lineLayouts = useRef<LineLayout[]>([]);
  const scrollY = useRef(0);
  const viewportHeight = useRef(0);
  const lastAutoScrolledIndex = useRef(-1);
  const [plainMode, setPlainMode] = useState(false);
  const lines = useMemo(() => plainMode && result?.plainText ? parsePlainLyrics(result.plainText) : result?.lines ?? [], [plainMode, result]);
  const syncedMode = Boolean(result?.synced && !plainMode);
  // currentTime comes from useAudioPlayerStatus; do not introduce an independent timer here.
  const activeIndex = useMemo(
    () => syncedMode ? getActiveLyricIndex(result?.lines ?? [], Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0) : -1,
    [currentTime, result?.lines, syncedMode],
  );
  const previousActiveIndex = useRef(-1);
  const emphasizedIndex = useRef(-1);
  const activeEmphasis = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    setPlainMode(false);
    lineLayouts.current = [];
    lastAutoScrolledIndex.current = -1;
    previousActiveIndex.current = -1;
    emphasizedIndex.current = -1;
    scrollY.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [result]);

  useEffect(() => {
    lineLayouts.current = [];
    lastAutoScrolledIndex.current = -1;
    previousActiveIndex.current = -1;
    emphasizedIndex.current = -1;
  }, [plainMode]);

  useEffect(() => {
    if (activeIndex < 0 || !syncedMode || activeIndex === previousActiveIndex.current) return;
    previousActiveIndex.current = activeIndex;
    const layout = lineLayouts.current[activeIndex];
    if (!layout || viewportHeight.current <= 0) return;
    const visibleTop = scrollY.current + 28;
    const visibleBottom = scrollY.current + viewportHeight.current - 28;
    const lineTop = layout.y;
    const lineBottom = layout.y + layout.height;
    if (lineTop >= visibleTop && lineBottom <= visibleBottom && lastAutoScrolledIndex.current !== -1) return;
    const target = Math.max(0, lineTop - Math.max(24, viewportHeight.current * 0.38));
    lastAutoScrolledIndex.current = activeIndex;
    scrollRef.current?.scrollTo({ y: target, animated: true });
  }, [activeIndex, syncedMode]);

  useEffect(() => {
    if (emphasizedIndex.current === activeIndex) return;
    emphasizedIndex.current = activeIndex;
    activeEmphasis.stopAnimation();
    activeEmphasis.setValue(0.82);
    Animated.timing(activeEmphasis, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [activeEmphasis, activeIndex]);

  return (
    <View style={[styles.container, compact && styles.compactContainer]}>
      {!compact && <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>LETRAS</Text>
          <Text style={styles.subtitle}>{result?.synced ? "Sincronizadas com a música" : "Texto da faixa"}</Text>
        </View>
        {result && <Text style={[styles.source, { color: accentColor }]}>LRCLIB</Text>}
      </View>}
      {loading ? <View style={compact ? styles.compactLoading : styles.emptyState} />
        : !result ? <View style={[styles.emptyState, compact && styles.compactEmptyState]}>{error ? <><MaterialIcons name="cloud-off" size={compact ? 26 : 38} color="rgba(255,255,255,0.55)" /><Text style={styles.emptyTitle}>Falha na busca das letras</Text><Text style={styles.emptyText}>{error}</Text>{onRetry && <Pressable onPress={onRetry} accessibilityRole="button" style={({ pressed }) => [styles.retryButton, { borderColor: accentColor }, pressed && { opacity: 0.7 }]}><Text style={[styles.retryText, { color: accentColor }]}>Tentar novamente</Text></Pressable>}</> : <Text style={styles.emptyTitle}>Nada por aqui</Text>}</View>
          : <>
            {result.syncedText && result.plainText && <View style={[styles.modeSwitch, compact && styles.compactModeSwitch]}>
              <Pressable onPress={() => setPlainMode(false)} accessibilityRole="button" accessibilityState={{ selected: !plainMode }} style={[styles.modeButton, !plainMode && { backgroundColor: accentColor }]}><Text style={[styles.modeLabel, !plainMode && styles.modeLabelActive]}>Sincronizadas</Text></Pressable>
              <Pressable onPress={() => setPlainMode(true)} accessibilityRole="button" accessibilityState={{ selected: plainMode }} style={[styles.modeButton, plainMode && { backgroundColor: accentColor }]}><Text style={[styles.modeLabel, plainMode && styles.modeLabelActive]}>Simples</Text></Pressable>
            </View>}
            <ScrollView
              ref={scrollRef}
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={100}
              onScroll={(event) => { scrollY.current = event.nativeEvent.contentOffset.y; }}
              onLayout={(event) => { viewportHeight.current = event.nativeEvent.layout.height; }}
              contentContainerStyle={[styles.lines, compact && styles.compactLines]}
            >
              {lines.map((line, index) => {
                const isActive = syncedMode && index === activeIndex;
                const lineContent = <Animated.Text allowFontScaling={false} textBreakStrategy="simple" style={[styles.line, isActive && styles.activeLine, isActive && { color: accentColor, opacity: activeEmphasis }]}>{line.text}</Animated.Text>;
                const lineStyle = [styles.lineButton, compact && styles.compactLineButton];
                const onLayout = (event: { nativeEvent: { layout: { y: number; height: number } } }) => {
                  lineLayouts.current[index] = { y: event.nativeEvent.layout.y, height: event.nativeEvent.layout.height };
                };
                return syncedMode && onSeek
                  ? <Pressable key={`${line.time}-${index}`} onLayout={onLayout} onPress={() => onSeek(line.time)} style={lineStyle}>{lineContent}</Pressable>
                  : <View key={`${line.time}-${index}`} onLayout={onLayout} style={lineStyle}>{lineContent}</View>;
              })}
            </ScrollView>
          </>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, paddingHorizontal: 20, paddingTop: 20 },
  compactContainer: { paddingHorizontal: 0, paddingTop: 0 },
  compactLoading: { flex: 1 },
  compactEmptyState: { flex: 0, alignItems: "flex-start", justifyContent: "flex-start", paddingHorizontal: 4, paddingVertical: 8, gap: 5 },
  retryButton: { marginTop: 5, borderWidth: 1, borderRadius: 15, paddingHorizontal: 13, paddingVertical: 7 },
  retryText: { fontSize: 12, fontWeight: "700" },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, paddingBottom: 8 },
  eyebrow: { color: "rgba(255,255,255,0.76)", fontSize: 11, fontWeight: "800", letterSpacing: 1.7 },
  subtitle: { color: "rgba(255,255,255,0.46)", fontSize: 12, marginTop: 5 },
  source: { fontSize: 9, fontWeight: "800", letterSpacing: 0.7, marginTop: 2 },
  lines: { paddingTop: 14, paddingBottom: 72 },
  compactLines: { paddingTop: 0, paddingBottom: 160 },
  modeSwitch: { flexDirection: "row", alignSelf: "flex-start", marginBottom: 8, padding: 3, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.09)", gap: 3 },
  compactModeSwitch: { marginLeft: 4, marginBottom: 5 },
  modeButton: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 9 },
  modeLabel: { color: "rgba(255,255,255,0.65)", fontSize: 11, fontWeight: "700" },
  modeLabelActive: { color: "#111" },
  lineButton: { minHeight: 58, justifyContent: "center", paddingVertical: 7 },
  compactLineButton: { minHeight: 42, justifyContent: "center", paddingVertical: 3 },
  line: { color: "rgba(255,255,255,0.38)", fontSize: 21, lineHeight: 32, fontWeight: "700", flexShrink: 1, includeFontPadding: false },
  activeLine: { color: "#fff", fontSize: 26, lineHeight: 38, fontWeight: "800" },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, gap: 10 },
  emptyTitle: { color: "#fff", fontSize: 17, fontWeight: "800", textAlign: "center" },
  emptyText: { color: "rgba(255,255,255,0.52)", fontSize: 13, lineHeight: 19, textAlign: "center" },
});
