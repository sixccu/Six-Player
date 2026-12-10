import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AmbientLights } from "@/components/ambient-lights";
import { MaterialIcons } from "@expo/vector-icons";

export default function SettingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <AmbientLights color="#303030" />
      <View style={[styles.content, { paddingTop: Math.max(24, insets.top + 12) }]}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={14} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Voltar">
            <MaterialIcons name="arrow-back" size={27} color="#fff" />
          </Pressable>
          <Text style={styles.headerTitle}>Definições</Text>
        </View>
        <Text style={styles.sectionTitle}>Geral</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000", overflow: "hidden" },
  content: { flex: 1, paddingHorizontal: 22, paddingTop: 24, zIndex: 1 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 34, minHeight: 44 },
  backButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, minWidth: 0, flexShrink: 1, color: "#fff", fontSize: 25, fontWeight: "700" },
  sectionTitle: { color: "#fff", fontSize: 17, fontWeight: "700", marginTop: 18 },
  pressed: { opacity: 0.68 },
});
