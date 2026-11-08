import { MaterialIcons } from "@expo/vector-icons";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";

const INSTAGRAM_URL = "https://www.instagram.com/onexxe?xtok=MWxjYjB2Z3lmYTE2MA==";

export type PlayerSettingsPopoverProps = {
  visible: boolean;
  width: number;
  version: string;
  accentColor: string;
  accentBorder: string;
  wallpaperType: "photo" | "video" | null;
  onPickWallpaper: () => void;
  onRemoveWallpaper: () => void;
};

export function PlayerSettingsPopover({
  visible,
  width,
  version,
  accentColor,
  accentBorder,
  wallpaperType,
  onPickWallpaper,
  onRemoveWallpaper,
}: PlayerSettingsPopoverProps) {
  const { height } = useWindowDimensions();
  if (!visible) return null;

  return (
      <View style={[styles.panel, { width, maxHeight: Math.max(96, height - 110), borderColor: accentBorder }]} accessibilityViewIsModal={false}>
      <ScrollView contentContainerStyle={styles.panelContent} showsVerticalScrollIndicator={false}>
      <Text style={styles.sectionTitle}>APARÊNCIA</Text>
      <Pressable
        onPress={onPickWallpaper}
        accessibilityRole="button"
        accessibilityLabel="Escolher wallpaper de foto ou vídeo de até 15 segundos"
        style={({ pressed }) => [styles.wallpaperRow, pressed && styles.pressed]}
      >
        <MaterialIcons name="wallpaper" size={20} color={accentColor} />
        <View style={styles.wallpaperText}>
          <Text style={styles.label}>Wallpaper</Text>
          <Text style={styles.hint}>
            {wallpaperType ? `Ativo: ${wallpaperType === "video" ? "vídeo" : "foto"}` : "Foto ou vídeo • até 15 s"}
          </Text>
        </View>
        <MaterialIcons name="add-photo-alternate" size={19} color="rgba(255,255,255,0.54)" />
      </Pressable>
      {wallpaperType && (
        <Pressable
          onPress={onRemoveWallpaper}
          accessibilityRole="button"
          accessibilityLabel="Remover wallpaper"
          style={({ pressed }) => [styles.removeWallpaperRow, pressed && styles.pressed]}
        >
          <MaterialIcons name="delete-outline" size={18} color="rgba(255,255,255,0.58)" />
          <Text style={styles.hint}>Remover wallpaper</Text>
        </Pressable>
      )}

      <View style={styles.separator} />
      <Text style={styles.sectionTitle}>CONTATO OU REDES</Text>
      <Pressable
        onPress={() => { void Linking.openURL(INSTAGRAM_URL).catch(() => undefined); }}
        accessibilityRole="link"
        accessibilityLabel="Abrir perfil do Instagram Onexxe"
        style={({ pressed }) => [styles.instagramRow, pressed && styles.pressed]}
      >
        <MaterialIcons name="photo-camera" size={20} color={accentColor} />
        <Text style={[styles.label, { flex: 1 }]}>Instagram</Text>
        <MaterialIcons name="open-in-new" size={17} color="rgba(255,255,255,0.54)" />
      </Pressable>

      <View style={styles.separator} />
      <Text style={styles.warning}>
        ⚠️ O app está recebendo atualizações importantes. Durante esse período, podem ocorrer instabilidades ou erros. Estamos trabalhando para melhorar sua experiência. Agradecemos a compreensão.
      </Text>
      <Text style={styles.version}>Versão {version}</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    top: 82,
    right: 18,
    zIndex: 30,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: 16,
    backgroundColor: "rgba(18,18,18,0.97)",
  },
  panelContent: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 12, gap: 4 },
  sectionTitle: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 10,
    letterSpacing: 1.2,
    fontWeight: "800",
    marginBottom: 3,
  },
  instagramRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  wallpaperRow: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  wallpaperText: { flex: 1, minWidth: 0, gap: 2 },
  removeWallpaperRow: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 30,
  },
  hint: { color: "rgba(255,255,255,0.5)", fontSize: 11 },
  label: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 13,
    fontWeight: "600",
  },
  pressed: { opacity: 0.65 },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  warning: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 11,
    marginTop: 2,
  },
  version: {
    color: "rgba(255,255,255,0.42)",
    fontSize: 10,
    marginTop: 3,
  },
});
