import { MaterialIcons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef } from "react";
import { ActivityIndicator, Animated, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { getActiveLyricIndex, getLyricProgress, type LyricsResult } from "@/lib/lyrics";

export type PlayerLyricsProps = {
  result: LyricsResult | null;
  loading: boolean;
  currentTime: number;
  accentColor: string;
  compact?: boolean;
  translated?: boolean;
  translationLoading?: boolean;
  onToggleTranslation?: () => void;
  onSeek?: (time: number) => void;
};

export function PlayerLyrics({ result, loading, currentTime, accentColor, compact = false, translated = false, translationLoading = false, onToggleTranslation, onSeek }: PlayerLyricsProps) {
  const scrollRef = useRef<ScrollView>(null);
  const lineOffsets = useRef<number[]>([]);
  const activeIndex = useMemo(() => result?.synced ? getActiveLyricIndex(result.lines, currentTime) : -1, [currentTime, result]);
  const progress = useMemo(() => result?.synced ? getLyricProgress(result.lines, activeIndex, currentTime) : 0, [activeIndex, currentTime, result]);
  const fill = useRef(new Animated.Value(0)).current;
  const previousActiveIndex = useRef(-1);

  useEffect(() => {
    if (activeIndex < 0) return;
    const y = lineOffsets.current[activeIndex] ?? Math.max(0, activeIndex * (compact ? 40 : 64));
    scrollRef.current?.scrollTo({ y: Math.max(0, y - (compact ? 72 : 100)), animated: true });
  }, [activeIndex, compact, result?.lines.length]);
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
        <View><Text style={styles.eyebrow}>{translated ? "LETRAS EM PORTUGUÊS" : "LETRAS"}</Text><Text style={styles.subtitle}>{result?.synced ? "Sincronizadas com a música" : "Texto da faixa"}</Text></View>
        <View style={styles.headerActions}>
          {onToggleTranslation && result && <Pressable onPress={onToggleTranslation} disabled={translationLoading} style={[styles.translationButton, { borderColor: accentColor }]} accessibilityRole="button" accessibilityLabel={translated ? "Mostrar letra original" : "Traduzir letra para português"}>
            {translationLoading ? <ActivityIndicator size="small" color={accentColor} /> : <><MaterialIcons name="language" size={15} color={accentColor} /><Text style={[styles.translationLabel, { color: accentColor }]}>{translated ? "ORIGINAL" : "PT"}</Text></>}
          </Pressable>}
          {result ? <Text style={[styles.source, { color: accentColor }]}>{result.source === "local" ? "ARQUIVO" : result.provider ?? "LRCLIB"}</Text> : null}
        </View>
      </View>}
      {loading ? <View style={[styles.emptyState, compact && styles.compactLoading]}><ActivityIndicator color={accentColor} />{!compact && <Text style={styles.emptyText}>Buscando letras…</Text>}</View>
        : !result ? <View style={styles.emptyState}><MaterialIcons name="lyrics" size={38} color="rgba(255,255,255,0.45)" /><Text style={styles.emptyTitle}>Letras não encontradas</Text><Text style={styles.emptyText}>Tente novamente mais tarde ou adicione um arquivo .lrc ao lado da música.</Text></View>
          : <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={[styles.lines, compact && styles.compactLines]}>
            {result.lines.map((line, index) => {
              const isActive = result.synced && index === activeIndex;
              const lineContent = <>
                <Text style={[styles.line, isActive && styles.activeLine, isActive && { color: accentColor }]}>{line.text}</Text>
                {isActive && <View style={styles.progressTrack}><Animated.View style={[styles.progressFill, { width: fill.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }), backgroundColor: accentColor }]} /></View>}
              </>;
              const lineStyle = [styles.lineButton, compact && styles.compactLineButton];
              return result.synced && onSeek
                ? <Pressable key={`${line.time}-${index}`} onLayout={(event) => { lineOffsets.current[index] = event.nativeEvent.layout.y; }} onPress={() => onSeek(line.time)} style={lineStyle}>{lineContent}</Pressable>
                : <View key={`${line.time}-${index}`} onLayout={(event) => { lineOffsets.current[index] = event.nativeEvent.layout.y; }} style={lineStyle}>{lineContent}</View>;
            })}
          </ScrollView>}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, paddingHorizontal: 20, paddingTop: 20 },
  compactContainer: { paddingHorizontal: 0, paddingTop: 0 },
  compactLoading: { flex: 0, alignItems: "flex-start", justifyContent: "flex-start", paddingHorizontal: 4, paddingVertical: 6 },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, paddingBottom: 8 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  translationButton: { minWidth: 48, height: 28, borderWidth: 1, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 8 },
  translationLabel: { fontSize: 9, fontWeight: "900", letterSpacing: 0.6 },
  eyebrow: { color: "rgba(255,255,255,0.76)", fontSize: 11, fontWeight: "800", letterSpacing: 1.7 },
  subtitle: { color: "rgba(255,255,255,0.46)", fontSize: 12, marginTop: 5 },
  source: { fontSize: 9, fontWeight: "800", letterSpacing: 0.7, marginTop: 2, maxWidth: 95 },
  lines: { paddingTop: 14, paddingBottom: 72 },
  compactLines: { paddingTop: 0, paddingBottom: 32 },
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
