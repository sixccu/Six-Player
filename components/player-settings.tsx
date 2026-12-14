import { MaterialIcons as NativeMaterialIcons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text as NativeText, View, useWindowDimensions } from "react-native";
import { PRIVACY_POLICY_LINES } from "@/lib/privacy-policy";
import { TERMS_OF_USE_LINES } from "@/lib/terms-of-use";

const INSTAGRAM_URL = "https://www.instagram.com/sixccu?fqnt=eGI1OWxwZHp2MHJx";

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
  wallpaperType: "photo" | "video" | null;
  performanceEnabled: boolean;
  onTogglePerformance: () => void;
  onPickWallpaper: () => void;
  onRemoveWallpaper: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
  dpiScale: number;
};

export function PlayerSettingsPopover({
  visible,
  width,
  version,
  accentColor,
  accentBorder,
  wallpaperType,
  performanceEnabled,
  onTogglePerformance,
  onPickWallpaper,
  onRemoveWallpaper,
  onOpenTerms,
  onOpenPrivacy,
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
          accessibilityLabel="Escolher imagem ou vídeo de até 15 segundos para wallpaper"
          style={({ pressed }) => [styles.wallpaperRow, pressed && styles.pressed]}
        >
          <DpiScaledIcon dpiScale={dpiScale} name="wallpaper" size={20} color={accentColor} />
          <View style={styles.wallpaperText}>
            <DpiScaledText dpiScale={dpiScale} style={styles.label}>Wallpaper</DpiScaledText>
            <DpiScaledText dpiScale={dpiScale} style={styles.hint}>
              {wallpaperType === "video" ? "Ativo: vídeo em loop e sem áudio" : wallpaperType === "photo" ? "Ativo: imagem" : "Imagem ou vídeo de até 15 segundos"}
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

        <Pressable
          onPress={onTogglePerformance}
          accessibilityRole="switch"
          accessibilityLabel="Função Performance"
          accessibilityHint="Reduz o consumo do dispositivo"
          accessibilityState={{ checked: performanceEnabled }}
          style={({ pressed }) => [styles.performanceRow, pressed && styles.pressed]}
        >
          <View style={styles.performanceCopy}>
            <DpiScaledText dpiScale={dpiScale} style={styles.label}>Função Performance</DpiScaledText>
            <DpiScaledText dpiScale={dpiScale} style={styles.hint}>Isso reduz o consumo do dispositivo</DpiScaledText>
          </View>
          <View style={[styles.performanceSwitch, { backgroundColor: performanceEnabled ? "#34C759" : accentColor }]}>
            <View style={[styles.performanceThumb, performanceEnabled ? styles.performanceThumbOn : styles.performanceThumbOff]} />
          </View>
        </Pressable>

        <View style={styles.separator} />
        <DpiScaledText dpiScale={dpiScale} style={styles.sectionTitle}>LEGAL</DpiScaledText>
        <Pressable onPress={onOpenTerms} accessibilityRole="button" accessibilityLabel="Ler Termos de Uso" style={({ pressed }) => [styles.legalRow, pressed && styles.pressed]}>
          <DpiScaledIcon dpiScale={dpiScale} name="description" size={20} color={accentColor} />
          <DpiScaledText dpiScale={dpiScale} style={[styles.label, { flex: 1 }]}>Termos de Uso</DpiScaledText>
          <DpiScaledIcon dpiScale={dpiScale} name="chevron-right" size={20} color="rgba(255,255,255,0.48)" />
        </Pressable>
        <Pressable onPress={onOpenPrivacy} accessibilityRole="button" accessibilityLabel="Ler Política de Privacidade" style={({ pressed }) => [styles.legalRow, pressed && styles.pressed]}>
          <DpiScaledIcon dpiScale={dpiScale} name="shield" size={20} color={accentColor} />
          <DpiScaledText dpiScale={dpiScale} style={[styles.label, { flex: 1 }]}>Política de Privacidade</DpiScaledText>
          <DpiScaledIcon dpiScale={dpiScale} name="chevron-right" size={20} color="rgba(255,255,255,0.48)" />
        </Pressable>

        <View style={styles.separator} />
        <DpiScaledText dpiScale={dpiScale} style={styles.sectionTitle}>CONTATO OU REDES</DpiScaledText>
        <Pressable
          onPress={() => { void Linking.openURL(INSTAGRAM_URL).catch(() => undefined); }}
          accessibilityRole="link"
          accessibilityLabel="Abrir perfil do Instagram do Six Player"
          style={({ pressed }) => [styles.instagramRow, pressed && styles.pressed]}
        >
          <DpiScaledIcon dpiScale={dpiScale} name="photo-camera" size={20} color={accentColor} />
          <DpiScaledText dpiScale={dpiScale} style={[styles.label, { flex: 1 }]}>Instagram</DpiScaledText>
          <DpiScaledIcon dpiScale={dpiScale} name="open-in-new" size={17} color="rgba(255,255,255,0.54)" />
        </Pressable>

        <View style={styles.separator} />
        <DpiScaledText dpiScale={dpiScale} style={styles.version}>Six Player · Versão {version}</DpiScaledText>
      </ScrollView>
    </View>
  );
}

export type LegalDocumentType = "terms" | "privacy";

export type LegalDocumentModalProps = {
  visible: boolean;
  documentType: LegalDocumentType;
  accentBorder: string;
  dpiScale: number;
  onClose: () => void;
};

export function LegalDocumentModal({ visible, documentType, accentBorder, dpiScale, onClose }: LegalDocumentModalProps) {
  const { width, height } = useWindowDimensions();
  const panelWidth = Math.max(0, Math.min(width - 32, 540 * dpiScale));
  const panelHeight = Math.max(200, Math.min(height - 40, height * 0.84));
  if (!visible) return null;

  const isTerms = documentType === "terms";
  const heading = isTerms ? "Termos de Uso" : "Política de Privacidade";
  const lines = isTerms ? TERMS_OF_USE_LINES : PRIVACY_POLICY_LINES;
  const openDocumentLink = (value: string) => {
    const url = value.includes("@") && !value.startsWith("http") ? `mailto:${value}` : value;
    void Linking.openURL(url).catch(() => undefined);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.termsOverlay}>
        <Pressable style={styles.termsBackdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel={`Fechar ${heading}`} />
        <View
          style={[styles.termsCard, { width: panelWidth, height: panelHeight, maxHeight: panelHeight, borderColor: accentBorder }]}
          accessibilityViewIsModal
        >
          <View style={styles.termsHeader}>
            <View style={styles.termsHeaderText}>
              <DpiScaledText dpiScale={dpiScale} style={styles.termsTitle}>{heading}</DpiScaledText>
              <DpiScaledText dpiScale={dpiScale} style={styles.termsSubtitle}>Six Player · disponível offline</DpiScaledText>
            </View>
          </View>
          <View style={styles.termsDivider} />
          <ScrollView style={styles.termsScroll} contentContainerStyle={styles.termsContent} showsVerticalScrollIndicator>
            {lines.map((line, index) => {
              const isMainTitle = index === 0;
              const isSectionHeading = /^\d+\./.test(line);
              const isBrandLine = line === "SIX PLAYER";
              const isMetadata = index > 0 && index < 6;
              const linkMatch = line.match(/https?:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/);
              const lineStyle = [
                styles.termsParagraph,
                isMainTitle && styles.termsDocumentTitle,
                isSectionHeading && styles.termsSectionHeading,
                isBrandLine && styles.termsSectionHeading,
                isMetadata && styles.termsMetadata,
              ];

              return (
                <DpiScaledText key={`${index}-${line}`} dpiScale={dpiScale} style={lineStyle}>
                  {linkMatch ? <>
                    {line.slice(0, linkMatch.index)}
                    <NativeText onPress={() => openDocumentLink(linkMatch[0])} style={styles.termsLink}>{linkMatch[0]}</NativeText>
                    {line.slice((linkMatch.index ?? 0) + linkMatch[0].length)}
                  </> : line}
                </DpiScaledText>
              );
            })}
          </ScrollView>
          <DpiScaledText dpiScale={dpiScale} style={styles.termsFooter}>Toque fora deste painel para fechar</DpiScaledText>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  panel: { position: "absolute", top: 82, right: 18, zIndex: 30, paddingHorizontal: 14, borderWidth: 1, borderRadius: 16, backgroundColor: "rgba(18,18,18,0.97)" },
  panelContent: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 12, gap: 4 },
  sectionTitle: { color: "rgba(255,255,255,0.5)", fontSize: 10, letterSpacing: 1.2, fontWeight: "800", marginBottom: 3 },
  instagramRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10 },
  wallpaperRow: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10 },
  legalRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  wallpaperText: { flex: 1, minWidth: 0, gap: 2 },
  performanceRow: { minHeight: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  performanceCopy: { flex: 1, minWidth: 0, gap: 3 },
  performanceSwitch: { width: 50, height: 30, borderRadius: 16, padding: 3, justifyContent: "center" },
  performanceThumb: { width: 24, height: 24, borderRadius: 12, backgroundColor: "#fff", elevation: 2 },
  performanceThumbOn: { alignSelf: "flex-end" },
  performanceThumbOff: { alignSelf: "flex-start" },
  removeWallpaperRow: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 30 },
  hint: { color: "rgba(255,255,255,0.5)", fontSize: 11 },
  label: { color: "rgba(255,255,255,0.9)", fontSize: 13, fontWeight: "600" },
  pressed: { opacity: 0.65 },
  separator: { height: StyleSheet.hairlineWidth, marginVertical: 4, backgroundColor: "rgba(255,255,255,0.14)" },
  version: { color: "rgba(255,255,255,0.42)", fontSize: 10, marginTop: 3 },
  termsOverlay: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16 },
  termsBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.68)" },
  termsCard: { borderWidth: 1, borderRadius: 22, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 12, backgroundColor: "rgba(14,14,14,0.99)", overflow: "hidden" },
  termsHeader: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 12 },
  termsHeaderText: { flex: 1, minWidth: 0 },
  termsTitle: { color: "#fff", fontSize: 19, fontWeight: "800" },
  termsSubtitle: { color: "rgba(255,255,255,0.5)", fontSize: 11, marginTop: 3 },
  termsDivider: { height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.16)" },
  termsScroll: { flex: 1, minHeight: 0, marginTop: 10 },
  termsContent: { paddingBottom: 12 },
  termsParagraph: { color: "rgba(255,255,255,0.78)", fontSize: 12, lineHeight: 18, marginBottom: 8 },
  termsDocumentTitle: { color: "#fff", fontSize: 15, lineHeight: 21, fontWeight: "800", marginTop: 4, marginBottom: 12 },
  termsSectionHeading: { color: "#fff", fontSize: 13, lineHeight: 19, fontWeight: "800", marginTop: 13, marginBottom: 5 },
  termsMetadata: { color: "rgba(255,255,255,0.48)", fontSize: 10, lineHeight: 15, marginBottom: 2 },
  termsLink: { color: "#65AFFF", textDecorationLine: "underline" },
  termsFooter: { color: "rgba(255,255,255,0.38)", textAlign: "center", fontSize: 10, marginTop: 7 },
});
