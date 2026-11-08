import { Image as ExpoImage } from "expo-image";
import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import type { AppWallpaper } from "@/lib/app-wallpaper";

type AppWallpaperLayerProps = {
  wallpaper: AppWallpaper | null;
  isActive: boolean;
  onError?: (uri: string) => void;
};

export function AppWallpaperLayer({ wallpaper, isActive, onError }: AppWallpaperLayerProps) {
  if (!wallpaper) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {wallpaper.type === "video" ? (
        <MutedWallpaperVideo key={wallpaper.uri} uri={wallpaper.uri} isActive={isActive} onError={onError} />
      ) : (
        <ExpoImage
          source={{ uri: wallpaper.uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          allowDownscaling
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

function MutedWallpaperVideo({ uri, isActive, onError }: { uri: string; isActive: boolean; onError?: (uri: string) => void }) {
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = true;
  });
  const errorReported = useRef(false);

  useEffect(() => {
    const subscription = player.addListener("statusChange", ({ status }) => {
      if (status === "error" && !errorReported.current) {
        errorReported.current = true;
        onError?.(uri);
      }
    });
    return () => subscription.remove();
  }, [onError, player, uri]);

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
