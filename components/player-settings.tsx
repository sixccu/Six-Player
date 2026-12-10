import { MaterialIcons as NativeMaterialIcons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text as NativeText, View, useWindowDimensions } from "react-native";

const INSTAGRAM_URL = "https://www.instagram.com/onexxe?xtok=MWxjYjB2Z3lmYTE2MA==";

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


export type PlayerSettingsPopoverProps = {
  visible: boolean;
  width: number;
  version: string;
  accentColor: string;
  accentBorder: string;
  wallpaperType: "photo" | null;
  onPickWallpaper: () => void;
  onRemoveWallpaper: () => void;
  dpiScale: number;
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
  dpiScale,
}: PlayerSettingsPopoverProps) {
  const { height } = useWindowDimensions();
  if (!visible) return null;

  return (
      <View style={[styles.panel, { width, maxHeight: Math.max(96, height - 110), borderColor: accentBorder }]} accessibilityViewIsModal={false}>
      <ScrollView contentContainerStyle={styles.panelContent} showsVerticalScrollIndicator={false}>
      <DpiScaledText dpiScale={dpiScale} style={styles.sectionTitle}>APARÊNCIA</DpiScaledText>
      <Pressable
        onPress={onPickWallpaper}
        accessibilityRole="button"
        accessibilityLabel="Escolher imagem estática para wallpaper"
        style={({ pressed }) => [styles.wallpaperRow, pressed && styles.pressed]}
      >
        <DpiScaledIcon dpiScale={dpiScale} name="wallpaper" size={20} color={accentColor} />
        <View style={styles.wallpaperText}>
          <DpiScaledText dpiScale={dpiScale} style={styles.label}>Wallpaper</DpiScaledText>
          <DpiScaledText dpiScale={dpiScale} style={styles.hint}>
            {wallpaperType ? "Ativo: imagem" : "Somente imagem estática"}
          </DpiScaledText>
        </View>
        <DpiScaledIcon dpiScale={dpiScale} name="add-photo-alternate" size={19} color="rgba(255,255,255,0.54)" />
      </Pressable>
      {wallpaperType && (
        <Pressable
          onPress={onRemoveWallpaper}
          accessibilityRole="button"
          accessibilityLabel="Remover wallpaper"
          style={({ pressed }) => [styles.removeWallpaperRow, pressed && styles.pressed]}
        >
          <DpiScaledIcon dpiScale={dpiScale} name="delete-outline" size={18} color="rgba(255,255,255,0.58)" />
          <DpiScaledText dpiScale={dpiScale} style={styles.hint}>Remover wallpaper</DpiScaledText>
        </Pressable>
      )}

      <View style={styles.separator} />
      <DpiScaledText dpiScale={dpiScale} style={styles.sectionTitle}>CONTATO OU REDES</DpiScaledText>
      <Pressable
        onPress={() => { void Linking.openURL(INSTAGRAM_URL).catch(() => undefined); }}
        accessibilityRole="link"
        accessibilityLabel="Abrir perfil do Instagram Onexxe"
        style={({ pressed }) => [styles.instagramRow, pressed && styles.pressed]}
      >
        <DpiScaledIcon dpiScale={dpiScale} name="photo-camera" size={20} color={accentColor} />
        <DpiScaledText dpiScale={dpiScale} style={[styles.label, { flex: 1 }]}>Instagram</DpiScaledText>
        <DpiScaledIcon dpiScale={dpiScale} name="open-in-new" size={17} color="rgba(255,255,255,0.54)" />
      </Pressable>

      <View style={styles.separator} />
      <DpiScaledText dpiScale={dpiScale} style={styles.warning}>
        ⚠️ O app está recebendo atualizações importantes. Durante esse período, podem ocorrer instabilidades ou erros. Estamos trabalhando para melhorar sua experiência. Agradecemos a compreensão.
      </DpiScaledText>
      <DpiScaledText dpiScale={dpiScale} style={styles.version}>Versão {version}</DpiScaledText>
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
