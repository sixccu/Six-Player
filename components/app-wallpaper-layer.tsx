import { Image as ExpoImage } from "expo-image";
import { VideoView, useVideoPlayer } from "expo-video";
import { useEffect, useRef } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { isValidWallpaperVideoDuration, type AppWallpaper } from "@/lib/app-wallpaper";

type AppWallpaperLayerProps = {
  wallpaper: AppWallpaper | null;
  onError?: (uri: string) => void;
};

type VideoWallpaperProps = {
  uri: string;
  onError?: (uri: string) => void;
};

function VideoWallpaper({ uri, onError }: VideoWallpaperProps) {
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = true;
    videoPlayer.volume = 0;
    videoPlayer.audioMixingMode = "mixWithOthers";
    videoPlayer.staysActiveInBackground = false;
    videoPlayer.showNowPlayingNotification = false;
    videoPlayer.keepScreenOnWhilePlaying = false;
  });

  useEffect(() => {
    let validDuration = false;
    let reportedError = false;
    const fail = () => {
      if (reportedError) return;
      reportedError = true;
      player.pause();
      onErrorRef.current?.(uri);
    };
    const playWhenActive = () => {
      if (validDuration && AppState.currentState === "active") {
        player.muted = true;
        player.volume = 0;
        player.play();
      }
    };
    const validateDuration = (durationSeconds: number) => {
      if (!isValidWallpaperVideoDuration(durationSeconds * 1000)) {
        fail();
        return;
      }
      validDuration = true;
      playWhenActive();
    };

    const sourceSubscription = player.addListener("sourceLoad", ({ duration }) => validateDuration(duration));
    const statusSubscription = player.addListener("statusChange", ({ status }) => {
      if (status === "error") fail();
      if (status === "readyToPlay" && player.duration > 0) validateDuration(player.duration);
    });
    const appStateSubscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") playWhenActive();
      else player.pause();
    });

    // The source can finish loading before the effect subscribes.
    if (player.duration > 0 && player.status === "readyToPlay") {
      validateDuration(player.duration);
    }
    return () => {
      sourceSubscription.remove();
      statusSubscription.remove();
      appStateSubscription.remove();
      player.pause();
    };
  }, [player, uri]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

export function AppWallpaperLayer({ wallpaper, onError }: AppWallpaperLayerProps) {
  if (!wallpaper) return null;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {wallpaper.type === "video" ? (
        <VideoWallpaper uri={wallpaper.uri} onError={onError} />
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
