import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";

export default function SettingsScreen() {
  const router = useRouter();

  return (
    <View style={styles.screen}>
      <StatusBar hidden />
      <View style={styles.content}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={14} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Voltar">
            <MaterialIcons name="arrow-back" size={27} color="#f2f2f2" />
          </Pressable>
          <Text style={styles.headerTitle}>Definições</Text>
        </View>

        <Text style={styles.sectionTitle}>Geral</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000" },
  content: { flex: 1, paddingHorizontal: 22, paddingTop: 24 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 34 },
  backButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#f1f3f3", fontSize: 25, fontWeight: "700" },
  sectionTitle: { color: "#16d6ad", fontSize: 17, fontWeight: "700", marginTop: 18 },
  pressed: { opacity: 0.62 },
});
