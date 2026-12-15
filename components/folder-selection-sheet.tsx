import { MaterialIcons as NativeMaterialIcons } from "@expo/vector-icons";
import { useEffect, useState, type ComponentProps } from "react";
import { FlatList, Image, Modal, Pressable, StyleSheet, Text as NativeText, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

function DpiScaledText({ dpiScale, style, ...props }: ComponentProps<typeof NativeText> & { dpiScale: number }) {
  const baseStyle = StyleSheet.flatten(style);
  if (!baseStyle || dpiScale === 1) return <NativeText style={style} {...props} />;
  const scaledStyle = { ...baseStyle };
  if (typeof baseStyle.fontSize === "number") scaledStyle.fontSize = baseStyle.fontSize * dpiScale;
  if (typeof baseStyle.lineHeight === "number") scaledStyle.lineHeight = baseStyle.lineHeight * dpiScale;
  return <NativeText style={scaledStyle} {...props} />;
}

function DpiScaledIcon({ dpiScale, size = 24, ...props }: ComponentProps<typeof NativeMaterialIcons> & { dpiScale: number }) {
  return <NativeMaterialIcons {...props} size={size * dpiScale} />;
}

export type SelectionTrack = { id: string; title: string; artist: string; coverUri?: string | null };

export type FolderSelectionSheetProps = {
  visible: boolean;
  title: string;
  tracks: SelectionTrack[];
  /** "library" mostra Favoritar/Excluir pasta; "trash" mostra Restaurar/Excluir. */
  mode: "library" | "trash";
  accentColor: string;
  accentSurface: string;
  accentBorder: string;
  dpiScale: number;
  onClose: () => void;
  onFavorite: (trackIds: string[]) => void;
  onDeleteFolder: (trackIds: string[]) => void;
  onRestore: (trackIds: string[]) => void;
  onDeletePermanently: (trackIds: string[]) => void;
};

/**
 * Barra que sobe ao segurar uma pasta. Mostra só as capas quadradas das
 * músicas da pasta, em uma faixa que rola para os lados; tocar na capa marca
 * um "correto". Sem nenhuma capa marcada, a ação vale para a pasta inteira.
 */
export function FolderSelectionSheet({
  visible,
  title,
  tracks,
  mode,
  accentColor,
  accentSurface,
  accentBorder,
  dpiScale,
  onClose,
  onFavorite,
  onDeleteFolder,
  onRestore,
  onDeletePermanently,
}: FolderSelectionSheetProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  useEffect(() => {
    if (visible) setSelectedIds([]);
  }, [visible, title]);
  const toggleTrack = (id: string) => {
    setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  };
  const targetIds = selectedIds.length > 0 ? selectedIds : tracks.map((track) => track.id);
  const run = (action: (ids: string[]) => void) => {
    action(targetIds);
    setSelectedIds([]);
    onClose();
  };
  const size = Math.round(74 * dpiScale);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const panelWidth = Math.max(0, Math.min(windowWidth - 32, 460 * dpiScale));
  const panelMaxHeight = Math.max(180, windowHeight - insets.top - insets.bottom - 40);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={[styles.backdrop, { backgroundColor: "rgba(0,0,0,0.52)" }]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar opções da pasta" />
        <View style={[styles.sheet, { width: panelWidth, maxHeight: panelMaxHeight, borderColor: accentBorder, backgroundColor: "rgba(12,12,12,0.98)" }]} accessibilityViewIsModal>
        <View style={styles.headerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <DpiScaledText dpiScale={dpiScale} numberOfLines={1} style={styles.title}>{title}</DpiScaledText>
            <DpiScaledText dpiScale={dpiScale} style={styles.hint}>
              {selectedIds.length > 0
                ? `${selectedIds.length} ${selectedIds.length === 1 ? "música marcada" : "músicas marcadas"}`
                : "Toque nas capas para escolher ou use a pasta inteira"}
            </DpiScaledText>
          </View>
          {selectedIds.length > 0 && (
            <Pressable onPress={() => setSelectedIds([])} hitSlop={8} accessibilityRole="button" accessibilityLabel="Limpar seleção">
              <DpiScaledText dpiScale={dpiScale} style={[styles.clearText, { color: accentColor }]}>Limpar</DpiScaledText>
            </Pressable>
          )}
        </View>
        <FlatList
          horizontal
          data={tracks}
          keyExtractor={(track) => track.id}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={5}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rail}
          ListEmptyComponent={<DpiScaledText dpiScale={dpiScale} style={styles.hint}>Pasta vazia</DpiScaledText>}
          renderItem={({ item: track }) => {
            const selected = selectedIds.includes(track.id);
            return <Pressable
              onPress={() => toggleTrack(track.id)}
              style={({ pressed }) => [{ width: size, height: size }, pressed && { opacity: 0.75 }]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`${selected ? "Desmarcar" : "Marcar"} ${track.title}`}
            >
              <View style={[styles.coverBox, { width: size, height: size, borderColor: selected ? accentColor : "rgba(255,255,255,0.12)" }]}
              >
                {track.coverUri
                  ? <Image source={{ uri: track.coverUri }} style={styles.cover} resizeMode="cover" />
                  : <View style={[styles.cover, styles.coverFallback]}><DpiScaledIcon dpiScale={dpiScale} name="music-note" size={22} color="rgba(255,255,255,0.6)" /></View>}
                {selected && <View style={[styles.check, { backgroundColor: accentColor }]}><DpiScaledIcon dpiScale={dpiScale} name="check" size={14} color="#000" /></View>}
              </View>
            </Pressable>;
          }}
        />
        <View style={styles.actions}>
          {mode === "library" ? (
            <>
              <Pressable onPress={() => run(onFavorite)} style={({ pressed }) => [styles.action, { backgroundColor: accentSurface, borderColor: accentBorder }, pressed && { opacity: 0.72 }]} accessibilityRole="button" accessibilityLabel="Favoritar músicas">
                <DpiScaledIcon dpiScale={dpiScale} name="star-border" size={22} color={accentColor} />
                <DpiScaledText dpiScale={dpiScale} style={[styles.actionText, { color: accentColor }]}>Favoritar</DpiScaledText>
              </Pressable>
              <Pressable onPress={() => run(onDeleteFolder)} style={({ pressed }) => [styles.action, { backgroundColor: "#151515", borderColor: accentBorder }, pressed && { opacity: 0.72 }]} accessibilityRole="button" accessibilityLabel="Excluir pasta">
                <DpiScaledIcon dpiScale={dpiScale} name="delete-outline" size={22} color="#ff6b6b" />
                <DpiScaledText dpiScale={dpiScale} style={[styles.actionText, { color: "#ff6b6b" }]}>Excluir pasta</DpiScaledText>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable onPress={() => run(onRestore)} style={({ pressed }) => [styles.action, { backgroundColor: accentSurface, borderColor: accentBorder }, pressed && { opacity: 0.72 }]} accessibilityRole="button" accessibilityLabel="Restaurar músicas">
                <DpiScaledIcon dpiScale={dpiScale} name="restore" size={22} color={accentColor} />
                <DpiScaledText dpiScale={dpiScale} style={[styles.actionText, { color: accentColor }]}>Restaurar</DpiScaledText>
              </Pressable>
              <Pressable onPress={() => run(onDeletePermanently)} style={({ pressed }) => [styles.action, { backgroundColor: "#151515", borderColor: accentBorder }, pressed && { opacity: 0.72 }]} accessibilityRole="button" accessibilityLabel="Excluir permanentemente">
                <DpiScaledIcon dpiScale={dpiScale} name="delete-forever" size={22} color="#ff6b6b" />
                <DpiScaledText dpiScale={dpiScale} style={[styles.actionText, { color: "#ff6b6b" }]}>Excluir</DpiScaledText>
              </Pressable>
            </>
          )}
        </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 20 },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: { alignSelf: "center", paddingTop: 18, paddingHorizontal: 18, paddingBottom: 20, borderWidth: 1, borderRadius: 24, gap: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { color: "#fff", fontSize: 17, fontWeight: "800" },
  hint: { color: "rgba(255,255,255,0.5)", fontSize: 11, marginTop: 3 },
  clearText: { fontSize: 12, fontWeight: "700" },
  rail: { gap: 10, paddingVertical: 2 },
  coverBox: { width: "100%", height: "100%", borderRadius: 12, borderWidth: 2, overflow: "hidden", backgroundColor: "#1a1a1a" },
  cover: { width: "100%", height: "100%" },
  coverFallback: { alignItems: "center", justifyContent: "center" },
  check: { position: "absolute", right: 4, top: 4, width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", gap: 10 },
  action: { flex: 1, minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 15, borderWidth: 1 },
  actionText: { fontSize: 14, fontWeight: "700" },
});
