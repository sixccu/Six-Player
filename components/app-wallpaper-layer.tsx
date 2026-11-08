import { useEffect } from "react";
import { Image, StyleSheet, View } from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import type { AppWallpaper } from "@/lib/app-wallpaper";

type AppWallpaperLayerProps = {
  wallpaper: AppWallpaper | null;
  isActive: boolean;
};

export function AppWallpaperLayer({ wallpaper, isActive }: AppWallpaperLayerProps) {
  if (!wallpaper) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {wallpaper.type === "video" ? (
        <MutedWallpaperVideo key={wallpaper.uri} uri={wallpaper.uri} isActive={isActive} />
      ) : (
        <Image source={{ uri: wallpaper.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} />
      )}
      <View style={styles.scrim} />
    </View>
  );
}

function MutedWallpaperVideo({ uri, isActive }: { uri: string; isActive: boolean }) {
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = true;
  });

  useEffect(() => {
    if (isActive) player.play();
    else player.pause();
    return () => player.pause();
  }, [isActive, player]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      nativeControls={false}
      contentFit="cover"
      surfaceType="textureView"
      allowsFullscreen={false}
    />
  );
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.38)",
  },
});
