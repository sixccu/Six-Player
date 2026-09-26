import { MaterialIcons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { getActiveLyricIndex, getLyricProgress, parsePlainLyrics, type LyricsResult } from "@/lib/lyrics";

export type PlayerLyricsProps = {
  result: LyricsResult | null;
  loading: boolean;
  currentTime: number;
  accentColor: string;
  compact?: boolean;
  error?: string;
  onRetry?: () => void;
  onSeek?: (time: number) => void;
};

export function PlayerLyrics({ result, loading, currentTime, accentColor, compact = false, error, onRetry, onSeek }: PlayerLyricsProps) {
  const scrollRef = useRef<ScrollView>(null);
  const lineOffsets = useRef<number[]>([]);
  const [plainMode, setPlainMode] = useState(false);
  const activeIndex = useMemo(() => result?.synced && !plainMode ? getActiveLyricIndex(result.lines, currentTime) : -1, [currentTime, plainMode, result]);
  const progress = useMemo(() => result?.synced ? getLyricProgress(result.lines, activeIndex, currentTime) : 0, [activeIndex, currentTime, result]);
  const fill = useRef(new Animated.Value(0)).current;
  const previousActiveIndex = useRef(-1);
  const lines = useMemo(() => plainMode && result?.plainText ? parsePlainLyrics(result.plainText) : result?.lines ?? [], [plainMode, result]);
  const syncedMode = Boolean(result?.synced && !plainMode);

  useEffect(() => {
    if (activeIndex < 0 || !syncedMode) return;
    const y = lineOffsets.current[activeIndex] ?? Math.max(0, activeIndex * (compact ? 40 : 64));
    scrollRef.current?.scrollTo({ y: Math.max(0, y - (compact ? 72 : 100)), animated: true });
  }, [activeIndex, compact, result?.lines.length, syncedMode]);
  useEffect(() => { setPlainMode(false); }, [result]);
  useEffect(() => {
    lineOffsets.current = [];
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [plainMode, result]);
  useEffect(() => {
    fill.stopAnimation();
    if (activeIndex < 0) { fill.setValue(0); previousActiveIndex.current = activeIndex; return; }
    if (previousActiveIndex.current !== activeIndex) fill.setValue(0);
    previousActiveIndex.current = activeIndex;
    Animated.timing(fill, { toValue: progress, duration: 90, useNativeDriver: false }).start();
  }, [activeIndex, fill, progress]);

  return (
    <View style={[styles.container, compact && styles.compactContainer]}>
      {!compact && <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>LETRAS</Text>
          <Text style={styles.subtitle}>{result?.synced ? "Sincronizadas com a música" : "Texto da faixa"}</Text>
        </View>
        {result && <Text style={[styles.source, { color: accentColor }]}>LRCLIB</Text>}
      </View>}
      {loading ? <View style={[styles.emptyState, compact && styles.compactLoading]}><ActivityIndicator color={accentColor} />{!compact && <Text style={styles.emptyText}>Buscando letras no LRCLIB…</Text>}</View>
        : !result ? <View style={[styles.emptyState, compact && styles.compactEmptyState]}>{error ? <><MaterialIcons name="cloud-off" size={compact ? 26 : 38} color="rgba(255,255,255,0.55)" /><Text style={styles.emptyTitle}>Falha na busca das letras</Text><Text style={styles.emptyText}>{error}</Text>{onRetry && <Pressable onPress={onRetry} accessibilityRole="button" style={({ pressed }) => [styles.retryButton, { borderColor: accentColor }, pressed && { opacity: 0.7 }]}><Text style={[styles.retryText, { color: accentColor }]}>Tentar novamente</Text></Pressable>}</> : <Text style={styles.emptyTitle}>Nada por aqui</Text>}</View>
          : <>
            {result.syncedText && result.plainText && <View style={[styles.modeSwitch, compact && styles.compactModeSwitch]}>
              <Pressable onPress={() => setPlainMode(false)} accessibilityRole="button" accessibilityState={{ selected: !plainMode }} style={[styles.modeButton, !plainMode && { backgroundColor: accentColor }]}><Text style={[styles.modeLabel, !plainMode && styles.modeLabelActive]}>Sincronizadas</Text></Pressable>
              <Pressable onPress={() => setPlainMode(true)} accessibilityRole="button" accessibilityState={{ selected: plainMode }} style={[styles.modeButton, plainMode && { backgroundColor: accentColor }]}><Text style={[styles.modeLabel, plainMode && styles.modeLabelActive]}>Simples</Text></Pressable>
            </View>}
            <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.lines, compact && styles.compactLines]}>
            {lines.map((line, index) => {
              const isActive = syncedMode && index === activeIndex;
              const lineContent = <>
                <Text style={[styles.line, isActive && styles.activeLine, isActive && { color: accentColor }]}>{line.text}</Text>
                {isActive && <View style={styles.progressTrack}><Animated.View style={[styles.progressFill, { width: fill.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }), backgroundColor: accentColor }]} /></View>}
              </>;
              const lineStyle = [styles.lineButton, compact && styles.compactLineButton];
              return syncedMode && onSeek
                ? <Pressable key={`${line.time}-${index}`} onLayout={(event) => { lineOffsets.current[index] = event.nativeEvent.layout.y; }} onPress={() => onSeek(line.time)} style={lineStyle}>{lineContent}</Pressable>
                : <View key={`${line.time}-${index}`} onLayout={(event) => { lineOffsets.current[index] = event.nativeEvent.layout.y; }} style={lineStyle}>{lineContent}</View>;
            })}
          </ScrollView></>}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, paddingHorizontal: 20, paddingTop: 20 },
  compactContainer: { paddingHorizontal: 0, paddingTop: 0 },
  compactLoading: { flex: 0, alignItems: "flex-start", justifyContent: "flex-start", paddingHorizontal: 4, paddingVertical: 6 },
  compactEmptyState: { flex: 0, alignItems: "flex-start", justifyContent: "flex-start", paddingHorizontal: 4, paddingVertical: 8, gap: 5 },
  retryButton: { marginTop: 5, borderWidth: 1, borderRadius: 15, paddingHorizontal: 13, paddingVertical: 7 },
  retryText: { fontSize: 12, fontWeight: "700" },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, paddingBottom: 8 },
  eyebrow: { color: "rgba(255,255,255,0.76)", fontSize: 11, fontWeight: "800", letterSpacing: 1.7 },
  subtitle: { color: "rgba(255,255,255,0.46)", fontSize: 12, marginTop: 5 },
  source: { fontSize: 9, fontWeight: "800", letterSpacing: 0.7, marginTop: 2 },
  lines: { paddingTop: 14, paddingBottom: 72 },
  compactLines: { paddingTop: 0, paddingBottom: 32 },
  modeSwitch: { flexDirection: "row", alignSelf: "flex-start", marginBottom: 8, padding: 3, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.09)", gap: 3 },
  compactModeSwitch: { marginLeft: 4, marginBottom: 5 },
  modeButton: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 9 },
  modeLabel: { color: "rgba(255,255,255,0.65)", fontSize: 11, fontWeight: "700" },
  modeLabelActive: { color: "#111" },
  lineButton: { minHeight: 54, justifyContent: "center", paddingVertical: 5 },
  compactLineButton: { minHeight: 38, justifyContent: "center", paddingVertical: 2 },
  line: { color: "rgba(255,255,255,0.42)", fontSize: 21, lineHeight: 29, fontWeight: "700" },
  activeLine: { color: "#fff", fontSize: 25, lineHeight: 33 },
  progressTrack: { height: 2, overflow: "hidden", borderRadius: 1, backgroundColor: "rgba(255,255,255,0.12)", marginTop: 3, width: "100%" },
  progressFill: { height: "100%", borderRadius: 1 },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, gap: 10 },
  emptyTitle: { color: "#fff", fontSize: 17, fontWeight: "800", textAlign: "center" },
  emptyText: { color: "rgba(255,255,255,0.52)", fontSize: 13, lineHeight: 19, textAlign: "center" },
});
