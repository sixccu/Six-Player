import { MaterialIcons as NativeMaterialIcons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { Animated, Easing, Image, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";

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
  accentBorder,
  dpiScale,
  onClose,
  onFavorite,
  onDeleteFolder,
  onRestore,
  onDeletePermanently,
}: FolderSelectionSheetProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  // A folha acompanha o dedo para baixo e fecha quando é arrastada.
  const translateY = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (visible) {
      translateY.setValue(48);
      setSelectedIds([]);
      Animated.timing(translateY, { toValue: 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }
  }, [visible, title, translateY]);
  const closeSheet = useCallback(() => {
    Animated.timing(translateY, { toValue: 640, duration: 170, easing: Easing.in(Easing.cubic), useNativeDriver: true })
      .start(({ finished }) => { if (finished) onClose(); });
  }, [onClose, translateY]);
  const dragResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderMove: (_, gesture) => {
      if (gesture.dy > 0) translateY.setValue(gesture.dy);
    },
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy > 110 || gesture.vy > 1.1) closeSheet();
      else Animated.timing(translateY, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => {
      Animated.timing(translateY, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    },
  }), [closeSheet, translateY]);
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

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {/* Sem escuridão: o fundo continua visível enquanto a barra está aberta. */}
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar opções da pasta" />
      <Animated.View style={[styles.sheet, { backgroundColor: "#0A0A0A", transform: [{ translateY }] }]}>
        <View {...dragResponder.panHandlers} style={styles.dragZone}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <DpiScaledText dpiScale={dpiScale} numberOfLines={1} style={[styles.title, { color: accentColor }]}>{title}</DpiScaledText>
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
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
          {tracks.map((track) => {
            const selected = selectedIds.includes(track.id);
            return (
              <Pressable
                key={track.id}
                onPress={() => toggleTrack(track.id)}
                style={({ pressed }) => [{ width: size, height: size }, pressed && { opacity: 0.75 }]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={`${selected ? "Desmarcar" : "Marcar"} ${track.title}`}
              >
                <View style={[styles.coverBox, { width: size, height: size, borderColor: selected ? accentColor : "rgba(255,255,255,0.12)" }]}>
                  {track.coverUri
                    ? <Image source={{ uri: track.coverUri }} style={styles.cover} resizeMode="cover" />
                    : <View style={[styles.cover, styles.coverFallback]}><DpiScaledIcon dpiScale={dpiScale} name="music-note" size={22} color="rgba(255,255,255,0.6)" /></View>}
                  {selected && (
                    <View style={[styles.check, { backgroundColor: accentColor }]}>
                      <DpiScaledIcon dpiScale={dpiScale} name="check" size={14} color="#000" />
                    </View>
                  )}
                </View>
              </Pressable>
            );
          })}
          {tracks.length === 0 && <DpiScaledText dpiScale={dpiScale} style={styles.hint}>Pasta vazia</DpiScaledText>}
        </ScrollView>
        <View style={styles.actions}>
          {mode === "library" ? (
            <>
              <Pressable onPress={() => run(onFavorite)} style={({ pressed }) => [styles.action, { backgroundColor: "#121212", borderColor: accentBorder }, pressed && { opacity: 0.72 }]} accessibilityRole="button" accessibilityLabel="Favoritar músicas">
                <DpiScaledIcon dpiScale={dpiScale} name="star-border" size={22} color={accentColor} />
                <DpiScaledText dpiScale={dpiScale} style={[styles.actionText, { color: accentColor }]}>Favoritar</DpiScaledText>
              </Pressable>
              <Pressable onPress={() => run(onDeleteFolder)} style={({ pressed }) => [styles.action, { backgroundColor: "#121212", borderColor: accentBorder }, pressed && { opacity: 0.72 }]} accessibilityRole="button" accessibilityLabel="Excluir pasta">
                <DpiScaledIcon dpiScale={dpiScale} name="delete-outline" size={22} color={accentColor} />
                <DpiScaledText dpiScale={dpiScale} style={[styles.actionText, { color: accentColor }]}>Excluir pasta</DpiScaledText>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable onPress={() => run(onRestore)} style={({ pressed }) => [styles.action, { backgroundColor: "#121212", borderColor: accentBorder }, pressed && { opacity: 0.72 }]} accessibilityRole="button" accessibilityLabel="Restaurar músicas">
                <DpiScaledIcon dpiScale={dpiScale} name="restore" size={22} color={accentColor} />
                <DpiScaledText dpiScale={dpiScale} style={[styles.actionText, { color: accentColor }]}>Restaurar</DpiScaledText>
              </Pressable>
              <Pressable onPress={() => run(onDeletePermanently)} style={({ pressed }) => [styles.action, { backgroundColor: "#121212", borderColor: accentBorder }, pressed && { opacity: 0.72 }]} accessibilityRole="button" accessibilityLabel="Excluir permanentemente">
                <DpiScaledIcon dpiScale={dpiScale} name="delete-forever" size={22} color={accentColor} />
                <DpiScaledText dpiScale={dpiScale} style={[styles.actionText, { color: accentColor }]}>Excluir</DpiScaledText>
              </Pressable>
            </>
          )}
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "transparent" },
  // Sem borda no topo e sem o tracinho central: a barra é só a superfície escura.
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 4, paddingHorizontal: 18, paddingBottom: 26, borderTopWidth: 0, gap: 14 },
  dragZone: { paddingTop: 6, paddingBottom: 2 },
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
  // Botões 100% escuros: antes eram translúcidos e deixavam o fundo vazar.
  actionText: { fontSize: 14, fontWeight: "700" },
});
