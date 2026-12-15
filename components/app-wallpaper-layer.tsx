import { Image as ExpoImage } from "expo-image";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";
import type { AppWallpaper } from "@/lib/app-wallpaper";

type AppWallpaperLayerProps = {
  wallpaper: AppWallpaper | null;
  onError?: (uri: string) => void;
};

export function AppWallpaperLayer({ wallpaper, onError }: AppWallpaperLayerProps) {
  const videoPlayer = useVideoPlayer({ uri: wallpaper?.type === "video" ? wallpaper.uri : "" }, (player) => {
    player.loop = true;
    player.muted = true;
    player.timeUpdateEventInterval = 0.25;
  });
  useEffect(() => {
    if (wallpaper?.type === "video") videoPlayer.play();
    else videoPlayer.pause();
  }, [videoPlayer, wallpaper?.type, wallpaper?.uri]);

  if (!wallpaper) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {wallpaper.type === "video" ? (
        <VideoView player={videoPlayer} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} allowsPictureInPicture={false} />
      ) : (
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
      )}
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
