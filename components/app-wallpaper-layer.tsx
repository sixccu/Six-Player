import { Image as ExpoImage } from "expo-image";
import { StyleSheet, View } from "react-native";
import type { AppWallpaper } from "@/lib/app-wallpaper";

type AppWallpaperLayerProps = {
  wallpaper: AppWallpaper | null;
  onError?: (uri: string) => void;
};

export function AppWallpaperLayer({ wallpaper, onError }: AppWallpaperLayerProps) {
  if (!wallpaper) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <ExpoImage
        source={{ uri: wallpaper.uri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        allowDownscaling
        autoplay={false}
        cachePolicy="none"
        recyclingKey={wallpaper.uri}
        transition={0}
        onError={() => onError?.(wallpaper.uri)}
      />
      <View style={styles.scrim} />
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.38)",
  },
});
