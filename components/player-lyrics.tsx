import { MaterialIcons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { getActiveLyricIndex, type LyricsResult } from "@/lib/lyrics";

export type PlayerLyricsProps = {
  result: LyricsResult | null;
  loading: boolean;
  currentTime: number;
  accentColor: string;
  compact?: boolean;
  onSeek?: (time: number) => void;
};

export function PlayerLyrics({ result, loading, currentTime, accentColor, compact = false, onSeek }: PlayerLyricsProps) {
  const scrollRef = useRef<ScrollView>(null);
  const activeIndex = useMemo(
    () => result?.synced ? getActiveLyricIndex(result.lines, currentTime) : -1,
    [currentTime, result],
  );

  useEffect(() => {
    if (!result?.synced || activeIndex < 0) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, activeIndex * (compact ? 40 : 64) - (compact ? 72 : 100)), animated: true });
  }, [activeIndex, compact, result?.synced]);

  return (
    <View style={[styles.container, compact && styles.compactContainer]}>
      {!compact && <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>LETRAS</Text>
          <Text style={styles.subtitle}>{result?.synced ? "Sincronizadas com a música" : "Texto da faixa"}</Text>
        </View>
        {result ? <Text style={[styles.source, { color: accentColor }]}>{result.source === "local" ? "ARQUIVO LRC" : "LRCLIB"}</Text> : null}
      </View>}
      {loading ? (
        <View style={[styles.emptyState, compact && styles.compactLoading]}>
          <ActivityIndicator color={accentColor} />
          {!compact && <Text style={styles.emptyText}>Buscando letras…</Text>}
        </View>
      ) : !result ? (
        <View style={styles.emptyState}>
          <MaterialIcons name="lyrics" size={38} color="rgba(255,255,255,0.45)" />
          <Text style={styles.emptyTitle}>Letras não encontradas</Text>
          <Text style={styles.emptyText}>Adicione um arquivo .lrc ao lado da música ou tente novamente com outra faixa.</Text>
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.lines, compact && styles.compactLines]}
        >
          {result.lines.map((line, index) => {
            const isActive = result.synced && index === activeIndex;
            const lineContent = (
              <Text style={[styles.line, isActive && styles.activeLine, isActive && { color: accentColor }]}>
                {line.text}
              </Text>
            );
            return result.synced && onSeek ? (
              <Pressable key={`${line.time}-${index}`} onPress={() => onSeek(line.time)} style={[styles.lineButton, compact && styles.compactLineButton]}>
                {lineContent}
              </Pressable>
            ) : (
              <View key={`${line.time}-${index}`} style={[styles.lineButton, compact && styles.compactLineButton]}>{lineContent}</View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, paddingHorizontal: 20, paddingTop: 20 },
  compactContainer: { paddingHorizontal: 0, paddingTop: 0 },
  compactLoading: { flex: 0, alignItems: "flex-start", justifyContent: "flex-start", paddingHorizontal: 4, paddingVertical: 6 },
  header: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, paddingBottom: 8 },
  eyebrow: { color: "rgba(255,255,255,0.76)", fontSize: 11, fontWeight: "800", letterSpacing: 1.7 },
  subtitle: { color: "rgba(255,255,255,0.46)", fontSize: 12, marginTop: 5 },
  source: { fontSize: 10, fontWeight: "800", letterSpacing: 1.1, marginTop: 2 },
  lines: { paddingTop: 14, paddingBottom: 72 },
  compactLines: { paddingTop: 0, paddingBottom: 32 },
  lineButton: { minHeight: 54, justifyContent: "center", paddingVertical: 5 },
  compactLineButton: { minHeight: 38, justifyContent: "center", paddingVertical: 2 },
  line: { color: "rgba(255,255,255,0.42)", fontSize: 21, lineHeight: 29, fontWeight: "700" },
  activeLine: { color: "#fff", fontSize: 25, lineHeight: 33 },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 22, gap: 10 },
  emptyTitle: { color: "#fff", fontSize: 17, fontWeight: "800", textAlign: "center" },
  emptyText: { color: "rgba(255,255,255,0.52)", fontSize: 13, lineHeight: 19, textAlign: "center" },
});
