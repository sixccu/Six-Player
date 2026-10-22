import { MaterialIcons } from "@expo/vector-icons";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

const INSTAGRAM_URL = "https://www.instagram.com/onexxe?xtok=MWxjYjB2Z3lmYTE2MA==";

export type PlayerSettingsPopoverProps = {
  visible: boolean;
  width: number;
  version: string;
  accentColor: string;
  accentBorder: string;
  removeBalls: boolean;
  ultraBatterySaver: boolean;
  desktopMode: boolean;
  togglesReady: boolean;
  onToggleRemoveBalls: () => void;
  onToggleUltraBatterySaver: () => void;
  onToggleDesktopMode: () => void;
};

function SettingsToggle({
  label,
  value,
  accentColor,
  disabled,
  onPress,
}: {
  label: string;
  value: boolean;
  accentColor: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityState={{ checked: value, disabled }}
        style={({ pressed }) => [
          styles.toggle,
          value && { backgroundColor: accentColor, borderColor: accentColor },
          disabled && styles.disabled,
          pressed && !disabled && styles.pressed,
        ]}
      >
        {value && <MaterialIcons name="check" size={16} color="#101010" />}
      </Pressable>
    </View>
  );
}

export function PlayerSettingsPopover({
  visible,
  width,
  version,
  accentColor,
  accentBorder,
  removeBalls,
  ultraBatterySaver,
  desktopMode,
  togglesReady,
  onToggleRemoveBalls,
  onToggleUltraBatterySaver,
  onToggleDesktopMode,
}: PlayerSettingsPopoverProps) {
  if (!visible) return null;

  return (
    <View style={[styles.panel, { width, borderColor: accentBorder }]} accessibilityViewIsModal={false}>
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
      <SettingsToggle label="Remover bolas" value={removeBalls} accentColor={accentColor} disabled={!togglesReady} onPress={onToggleRemoveBalls} />
      <SettingsToggle label="Economizar bateria ultra" value={ultraBatterySaver} accentColor={accentColor} disabled={!togglesReady} onPress={onToggleUltraBatterySaver} />
      <SettingsToggle label="Modo desktop (paisagem)" value={desktopMode} accentColor={accentColor} disabled={!togglesReady} onPress={onToggleDesktopMode} />

      <View style={styles.separator} />
      <Text style={styles.warning}>
        ⚠️ O app está recebendo atualizações importantes. Durante esse período, podem ocorrer instabilidades ou erros. Estamos trabalhando para melhorar sua experiência. Agradecemos a compreensão.
      </Text>
      <Text style={styles.version}>Versão {version}</Text>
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
    paddingTop: 14,
    paddingBottom: 12,
    borderWidth: 1,
    borderRadius: 16,
    backgroundColor: "rgba(18,18,18,0.97)",
    gap: 4,
  },
  sectionTitle: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 10,
    letterSpacing: 1.2,
    fontWeight: "800",
    marginBottom: 3,
  },
  instagramRow: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  row: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  label: {
    color: "rgba(255,255,255,0.9)",
    fontSize: 13,
    fontWeight: "600",
  },
  toggle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.4)",
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.65 },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  warning: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  version: {
    color: "rgba(255,255,255,0.42)",
    fontSize: 10,
    marginTop: 3,
  },
});
