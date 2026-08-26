import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";

type WallpaperMode = "ambient" | "black";

function SettingsRow({
  icon,
  title,
  subtitle,
  onPress,
  right,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  title: string;
  subtitle?: string;
  onPress?: () => void;
  right?: React.ReactNode;
}) {
  const content = (
    <View style={styles.rowContent}>
      <MaterialIcons name={icon} size={22} color="#a7abad" style={styles.rowIcon} />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        {subtitle ? <Text style={styles.rowSubtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );

  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      {content}
    </Pressable>
  ) : (
    <View style={styles.row}>{content}</View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const [wallpaperOpen, setWallpaperOpen] = useState(false);
  const [wallpaperMode, setWallpaperMode] = useState<WallpaperMode>("ambient");
  const [notifications, setNotifications] = useState(true);
  const [pauseOnDisconnect, setPauseOnDisconnect] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem("one.wallpaperMode").then((value) => {
      if (value === "black" || value === "ambient") setWallpaperMode(value);
    }).catch(() => undefined);
  }, []);

  const chooseWallpaper = (mode: WallpaperMode) => {
    setWallpaperMode(mode);
    AsyncStorage.setItem("one.wallpaperMode", mode).catch(() => undefined);
  };

  return (
    <View style={styles.screen}>
      <StatusBar hidden />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={14} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Voltar">
            <MaterialIcons name="arrow-back" size={27} color="#f2f2f2" />
          </Pressable>
          <Text style={styles.headerTitle}>Definições</Text>
        </View>

        <Text style={styles.sectionTitle}>Geral</Text>
        <SettingsRow icon="wallpaper" title="Wallpaper" subtitle={wallpaperOpen ? "Escolha o fundo do player" : "Personalize o fundo do player"} onPress={() => setWallpaperOpen((open) => !open)} right={<MaterialIcons name={wallpaperOpen ? "keyboard-arrow-up" : "keyboard-arrow-down"} size={24} color="#717779" />} />
        {wallpaperOpen ? (
          <View style={styles.wallpaperOptions}>
            <Pressable onPress={() => chooseWallpaper("ambient")} style={({ pressed }) => [styles.wallpaperOption, wallpaperMode === "ambient" && styles.wallpaperSelected, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Usar bolas cinza">
              <View style={styles.ambientPreview}><View style={styles.ambientPreviewBallTop} /><View style={styles.ambientPreviewBallBottom} /></View>
              <Text style={styles.optionText}>Bolas cinza</Text>
              {wallpaperMode === "ambient" ? <MaterialIcons name="check" size={20} color="#fff" /> : null}
            </Pressable>
            <Pressable onPress={() => chooseWallpaper("black")} style={({ pressed }) => [styles.wallpaperOption, wallpaperMode === "black" && styles.wallpaperSelected, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Usar preto puro">
              <View style={styles.blackPreview} />
              <Text style={styles.optionText}>Preto puro</Text>
              {wallpaperMode === "black" ? <MaterialIcons name="check" size={20} color="#fff" /> : null}
            </Pressable>
          </View>
        ) : null}
        <SettingsRow icon="music-note" title="Escanear músicas" subtitle="Atualizar a biblioteca de músicas do dispositivo" />
        <SettingsRow icon="visibility-off" title="Músicas ocultas" subtitle="Visualize e gerencie as músicas ocultas" />
        <SettingsRow icon="swap-vert" title="Transferência de música" subtitle="Transfira suas músicas entre dispositivos" />

        <Text style={styles.sectionTitle}>Reprodução</Text>
        <SettingsRow icon="phonelink" title="Reprodução simultânea" subtitle="Permitir reprodução junto com outros aplicativos" right={<Switch value={false} onValueChange={() => undefined} trackColor={{ false: "#26292a", true: "#164f45" }} thumbColor="#c8ced0" />} />
        <SettingsRow icon="sync" title="Desbotamento cruzado" subtitle="A música anterior desaparece suavemente" right={<Switch value={false} onValueChange={() => undefined} trackColor={{ false: "#26292a", true: "#164f45" }} thumbColor="#c8ced0" />} />
        <SettingsRow icon="pause-circle-outline" title="Pausar ao desconectar" subtitle="Pause a reprodução ao desconectar o fone" right={<Switch value={pauseOnDisconnect} onValueChange={setPauseOnDisconnect} trackColor={{ false: "#26292a", true: "#164f45" }} thumbColor={pauseOnDisconnect ? "#22d3aa" : "#c8ced0"} />} />

        <Text style={styles.sectionTitle}>Preferência</Text>
        <SettingsRow icon="notifications-none" title="Notificações" subtitle="Exibir controles de reprodução do one" right={<Switch value={notifications} onValueChange={setNotifications} trackColor={{ false: "#26292a", true: "#164f45" }} thumbColor={notifications ? "#22d3aa" : "#c8ced0"} />} />
        <SettingsRow icon="language" title="Idioma" subtitle="Padrão do sistema" />

        <Text style={styles.sectionTitle}>Ajuda</Text>
        <SettingsRow icon="help-outline" title="Perguntas frequentes" subtitle="Ajude você a usar o aplicativo melhor" />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000" },
  content: { paddingHorizontal: 22, paddingTop: 24, paddingBottom: 56 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 34 },
  backButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#f1f3f3", fontSize: 25, fontWeight: "700" },
  sectionTitle: { color: "#16d6ad", fontSize: 17, fontWeight: "700", marginTop: 18, marginBottom: 10 },
  row: { minHeight: 68, justifyContent: "center", paddingVertical: 9 },
  rowContent: { flexDirection: "row", alignItems: "center", minHeight: 50 },
  rowIcon: { width: 35, marginRight: 10 },
  rowText: { flex: 1, paddingRight: 10 },
  rowTitle: { color: "#e7e9e9", fontSize: 16, fontWeight: "500" },
  rowSubtitle: { color: "#707778", fontSize: 13, lineHeight: 18, marginTop: 2 },
  pressed: { opacity: 0.62 },
  wallpaperOptions: { marginLeft: 45, marginTop: -2, marginBottom: 7, borderLeftWidth: 1, borderLeftColor: "#252a2a", paddingLeft: 12 },
  wallpaperOption: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 8, borderRadius: 10 },
  wallpaperSelected: { backgroundColor: "#101313" },
  optionText: { color: "#dfe3e3", flex: 1, fontSize: 14 },
  ambientPreview: { width: 38, height: 28, borderRadius: 6, backgroundColor: "#050505", overflow: "hidden" },
  ambientPreviewBallTop: { position: "absolute", width: 24, height: 24, borderRadius: 12, backgroundColor: "#626767", top: -10, left: -8 },
  ambientPreviewBallBottom: { position: "absolute", width: 24, height: 24, borderRadius: 12, backgroundColor: "#3e4343", bottom: -10, right: -8 },
  blackPreview: { width: 38, height: 28, borderRadius: 6, backgroundColor: "#000", borderWidth: 1, borderColor: "#252a2a" },
});
