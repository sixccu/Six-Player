import { useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";

function AmbientBackground() {
  const upperDrift = useRef(new Animated.Value(0)).current;
  const lowerDrift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const upperAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(upperDrift, { toValue: 1, duration: 18000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(upperDrift, { toValue: 0, duration: 18000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const lowerAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(lowerDrift, { toValue: 1, duration: 21000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(lowerDrift, { toValue: 0, duration: 21000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    upperAnimation.start();
    lowerAnimation.start();
    return () => {
      upperAnimation.stop();
      lowerAnimation.stop();
    };
  }, [lowerDrift, upperDrift]);

  return (
    <View pointerEvents="none" style={styles.ambientContainer}>
      <Animated.View style={[styles.ambientBallTop, {
        transform: [
          { translateX: upperDrift.interpolate({ inputRange: [0, 1], outputRange: [-18, 24] }) },
          { translateY: upperDrift.interpolate({ inputRange: [0, 1], outputRange: [18, -8] }) },
        ],
      }]} />
      <Animated.View style={[styles.ambientBallBottom, {
        transform: [
          { translateX: lowerDrift.interpolate({ inputRange: [0, 1], outputRange: [20, -24] }) },
          { translateY: lowerDrift.interpolate({ inputRange: [0, 1], outputRange: [-16, 22] }) },
        ],
      }]} />
    </View>
  );
}

export default function SettingsScreen() {
  const router = useRouter();

  return (
    <View style={styles.screen}>
      <StatusBar hidden />
      <AmbientBackground />
      <View style={styles.content}>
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
  ambientContainer: { ...StyleSheet.absoluteFillObject, overflow: "hidden", backgroundColor: "#000" },
  ambientBallTop: { position: "absolute", top: -118, left: -116, width: 260, height: 260, borderRadius: 130, backgroundColor: "rgba(115,115,115,0.2)" },
  ambientBallBottom: { position: "absolute", right: -124, bottom: -126, width: 270, height: 270, borderRadius: 135, backgroundColor: "rgba(115,115,115,0.2)" },
  content: { flex: 1, paddingHorizontal: 22, paddingTop: 24, zIndex: 1 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 16, marginBottom: 34 },
  backButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#fff", fontSize: 25, fontWeight: "700" },
  sectionTitle: { color: "#fff", fontSize: 17, fontWeight: "700", marginTop: 18 },
  pressed: { opacity: 0.68 },
});
