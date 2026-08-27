import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { getApiBaseUrl } from "@/constants/oauth";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Animated, Easing, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";

import { trpc } from "@/lib/trpc";
import { getWallpaperTheme } from "@/lib/wallpaper-theme";
import { resolveWallpaperUrl } from "@/lib/wallpaper-url";
import { WALLPAPER_DRIFT, WALLPAPER_FALLBACK_ASSET, WALLPAPER_OPACITY, WALLPAPER_SHADE_COLOR } from "@/lib/wallpaper-constants";

const SELECTED_WALLPAPER_KEY = "one.selectedWallpaper.v1";

type Wallpaper = {
  id: string;
  name: string;
  imageUrl: string;
  themeColor?: string;
};

function SettingsWallpaper({ imageUrl }: { imageUrl?: string }) {
  const resolvedImageUrl = resolveWallpaperUrl(imageUrl, getApiBaseUrl());
  const wallpaperSource = resolvedImageUrl ? { uri: resolvedImageUrl } : WALLPAPER_FALLBACK_ASSET;
  const drift = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, { toValue: 1, duration: WALLPAPER_DRIFT.forwardDuration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0, duration: WALLPAPER_DRIFT.reverseDuration, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [drift]);

  const transform = {
    transform: [
      { translateX: drift.interpolate({ inputRange: [0, 1], outputRange: WALLPAPER_DRIFT.translateX }) },
      { translateY: drift.interpolate({ inputRange: [0, 1], outputRange: WALLPAPER_DRIFT.translateY }) },
      { scale: drift.interpolate({ inputRange: [0, 1], outputRange: WALLPAPER_DRIFT.scale }) },
    ],
  };

  return (
    <View pointerEvents="none" style={styles.wallpaperContainer}>
      <View style={styles.wallpaperBase} />
      <Animated.Image source={wallpaperSource} style={[styles.wallpaperImage, transform]} resizeMode="cover" />
      <View style={styles.wallpaperShade} />
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const [wallpaperOpen, setWallpaperOpen] = useState(false);
  const [selectedWallpaperId, setSelectedWallpaperId] = useState<string | null>(null);
  const wallpapersQuery = trpc.wallpapers.list.useQuery(undefined, { staleTime: 5 * 60 * 1000 });
  const wallpapers = useMemo(() => (wallpapersQuery.data ?? []) as Wallpaper[], [wallpapersQuery.data]);
  const selectedWallpaper = useMemo(() => wallpapers.find((wallpaper) => wallpaper.id === selectedWallpaperId) ?? wallpapers[0], [selectedWallpaperId, wallpapers]);
  const wallpaperTheme = useMemo(() => getWallpaperTheme(selectedWallpaper?.themeColor), [selectedWallpaper?.themeColor]);

  useEffect(() => {
    void AsyncStorage.getItem(SELECTED_WALLPAPER_KEY).then((stored) => {
      if (!stored) return;
      try {
        const parsed = JSON.parse(stored) as { id?: string } | string;
        setSelectedWallpaperId(typeof parsed === "string" ? parsed : parsed.id ?? null);
      } catch {
        setSelectedWallpaperId(stored);
      }
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!selectedWallpaperId && wallpapers[0]) setSelectedWallpaperId(wallpapers[0].id);
  }, [selectedWallpaperId, wallpapers]);

  async function selectWallpaper(wallpaper: Wallpaper) {
    setSelectedWallpaperId(wallpaper.id);
    await AsyncStorage.setItem(SELECTED_WALLPAPER_KEY, JSON.stringify({ id: wallpaper.id, imageUrl: wallpaper.imageUrl, name: wallpaper.name }));
  }

  return (
    <View style={styles.screen}>
      <StatusBar hidden />
      <SettingsWallpaper imageUrl={selectedWallpaper?.imageUrl} />
      <View style={styles.content}>
        <View style={[styles.topBar, { borderBottomColor: wallpaperTheme.accentBorder }]}>
          <Pressable onPress={() => router.back()} hitSlop={14} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Voltar">
            <MaterialIcons name="arrow-back" size={27} color={wallpaperTheme.accentText} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: wallpaperTheme.accentText }]}>Definições</Text>
        </View>

        <Text style={[styles.sectionTitle, { color: wallpaperTheme.accentText }]}>Geral</Text>
        <Pressable onPress={() => setWallpaperOpen((open) => !open)} style={({ pressed }) => [styles.optionRow, { borderBottomColor: wallpaperTheme.accentBorder }, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Abrir opções de Wallpaper">
          <Text style={[styles.optionTitle, { color: wallpaperTheme.accentText }]}>Wallpaper</Text>
          <MaterialIcons name={wallpaperOpen ? "expand-less" : "expand-more"} size={24} color={wallpaperTheme.accentText} />
        </Pressable>

        {wallpaperOpen && (
          <View style={styles.wallpaperList}>
            {wallpapersQuery.isLoading && <ActivityIndicator color={wallpaperTheme.accentText} style={styles.loader} />}
            {wallpapersQuery.isError && <Text style={styles.statusText}>Não foi possível carregar os wallpapers.</Text>}
            {wallpapers.map((wallpaper) => {
              const selected = selectedWallpaperId === wallpaper.id;
              return (
                <Pressable key={wallpaper.id} onPress={() => void selectWallpaper(wallpaper)} style={({ pressed }) => [styles.wallpaperCard, selected && styles.wallpaperCardSelected, selected && { borderColor: wallpaperTheme.accentText }, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`Selecionar ${wallpaper.name}`}>
                  <Image source={{ uri: resolveWallpaperUrl(wallpaper.imageUrl, getApiBaseUrl()) }} style={styles.wallpaperPreview} resizeMode="cover" />
                  <View style={styles.wallpaperNameOverlay}>
                    <Text style={styles.wallpaperName} numberOfLines={1}>{wallpaper.name}</Text>
                  </View>
                  {selected && <View style={[styles.selectedBadge, { backgroundColor: wallpaperTheme.accentText }]}><MaterialIcons name="check" size={18} color="#000" /></View>}
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000", overflow: "hidden" },
  wallpaperContainer: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
  wallpaperBase: { ...StyleSheet.absoluteFillObject, backgroundColor: "#03030a" },
  wallpaperImage: { ...StyleSheet.absoluteFillObject, opacity: WALLPAPER_OPACITY },
  wallpaperShade: { ...StyleSheet.absoluteFillObject, backgroundColor: WALLPAPER_SHADE_COLOR },
  content: { flex: 1, paddingHorizontal: 22, paddingTop: 24, zIndex: 1 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 34 },
  backButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#f1f3f3", fontSize: 25, fontWeight: "700" },
  sectionTitle: { color: "#16d6ad", fontSize: 17, fontWeight: "700", marginTop: 18 },
  optionRow: { minHeight: 52, marginTop: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#1d1d1d", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  optionTitle: { color: "#f1f3f3", fontSize: 16, fontWeight: "600" },
  wallpaperList: { paddingTop: 14, gap: 14 },
  wallpaperCard: { height: 230, borderRadius: 16, overflow: "hidden", borderWidth: 1, borderColor: "#202020", backgroundColor: "#0b0b0b" },
  wallpaperCardSelected: { borderColor: "#16d6ad", borderWidth: 2 },
  wallpaperPreview: { width: "100%", height: "100%" },
  wallpaperNameOverlay: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: "rgba(0,0,0,0.48)" },
  wallpaperName: { color: "#fff", fontSize: 16, fontWeight: "700" },
  selectedBadge: { position: "absolute", right: 12, bottom: 12, width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "#16d6ad" },
  loader: { paddingVertical: 20 },
  statusText: { color: "#929292", fontSize: 14, paddingVertical: 16 },
  pressed: { opacity: 0.68 },
});
