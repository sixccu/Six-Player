import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { PlayerFluidBackground } from "@/components/player-fluid-background";
import { buildFluidBaseColor, buildFluidPalette, normalizeCoverPalette } from "@/lib/fluid-palette";

/**
 * Development-only harness used to screenshot the expanded player backdrop in
 * isolation. Pass `?color=%23c4452f` (and optionally `?palette=%23..,%23..`) to
 * preview how the field reacts to a specific cover.
 */
export default function FluidPreviewScreen() {
  const params = useLocalSearchParams<{ color?: string; palette?: string }>();
  const dominantColor = params.color ?? "#c4452f";
  const coverPalette = useMemo(() => normalizeCoverPalette(params.palette?.split(",")), [params.palette]);
  const palette = useMemo(
    () => buildFluidPalette({ dominantColor, coverPalette }),
    [coverPalette, dominantColor],
  );
  const baseColor = useMemo(
    () => buildFluidBaseColor({ dominantColor, coverPalette }),
    [coverPalette, dominantColor],
  );

  return (
    <View style={[styles.screen, { backgroundColor: baseColor }]}>
      <PlayerFluidBackground palette={palette} baseColor={baseColor} isPlaying />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, overflow: "hidden" },
});
