import { MaterialIcons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as MediaLibrary from "expo-media-library";
import * as Battery from "expo-battery";
import * as ScreenOrientation from "expo-screen-orientation";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { Asset } from "expo-asset";
import { setAudioModeAsync, setIsAudioActiveAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useVideoPlayer, VideoView, type VideoPlayer } from "expo-video";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ActivityIndicator,
  Animated,
  AppState,
  Easing,
  FlatList,
  PanResponder,
  RefreshControl,
  Image,
  Modal,
  Platform,
  Pressable,
  Linking,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  NativeModules,
  DeviceEventEmitter,
  useWindowDimensions,
} from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { getApiBaseUrl } from "@/constants/oauth";
import { trpc } from "@/lib/trpc";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { getWallpaperTheme, lightenHex } from "@/lib/wallpaper-theme";
import { resolveWallpaperUrl } from "@/lib/wallpaper-url";
import { formatPlaybackSpeed, normalizePlaybackSpeed, playbackSpeedFromOffset, playbackSpeedProgress } from "@/lib/playback-speed";
import { WALLPAPER_DRIFT, WALLPAPER_FALLBACK_ASSET, WALLPAPER_OPACITY, WALLPAPER_SHADE_COLOR } from "@/lib/wallpaper-constants";

const USER_LOGO = require("../../assets/images/icon.png");
const APP_LOGO_ASSET = Asset.fromModule(USER_LOGO);
const APP_LOGO_URI = APP_LOGO_ASSET.localUri ?? APP_LOGO_ASSET.uri;
const INSTAGRAM_URL = "https://www.instagram.com/onexxe?igsh=MXhiZXVidmFybWh3Zw==";

type Track = {
  id: string;
  title: string;
  artist: string;
  album?: string;
  uri?: string;
  duration?: number;
  coverUri?: string;
  dominantColor?: string;
  assetId?: string;
  bitrateMbps?: number;
};

type PlaybackMode = "off" | "auto" | "repeat";

type LocalVideo = {
  id: string;
  filename: string;
  uri: string;
};

type PlaybackResume = {
  trackId: string;
  position: number;
  speed: number;
};

type PlayTrackOptions = {
  openPlayer?: boolean;
  autoPlay?: boolean;
};

function normalizeMediaName(value: string) {
  return cleanTrackTitle(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\\s+/g, " ")
    .trim();
}

function findMatchingVideo(track: Pick<Track, "title" | "artist">, videos: LocalVideo[]) {
  const target = normalizeMediaName(`${track.artist} ${track.title}`);
  const titleTarget = normalizeMediaName(track.title);
  if (!target && !titleTarget) return undefined;
  return videos
    .map((video) => {
      const name = normalizeMediaName(video.filename);
      const score = name === target ? 100 : name.includes(target) ? 80 : name.includes(titleTarget) ? 60 : titleTarget.includes(name) ? 40 : 0;
      return { video, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.video.filename.length - b.video.filename.length)[0]?.video;
}

const TEST_AUDIO_ASSET = require("../../assets/audio/ivoxygen-write-my-name-30s.mp3");
const TEST_COVER_ASSET = require("../../assets/images/ilove-hatemyself-cover.jpg");
const TEST_COVER_URI = Asset.fromModule(TEST_COVER_ASSET).uri;
const TEST_TRACK_ID = "bundled-ivoxygen-write-my-name-30s";
const TEST_TRACK_DURATION = 30.024;

function formatTime(value = 0) {
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function ArtistLabel({ artist, bitrateMbps, style }: { artist: string; bitrateMbps?: number; style: object }) {
  const formattedBitrate = formatBitrateK(bitrateMbps);
  return (
    <View style={styles.artistLabel}>
      <Text numberOfLines={1} style={[style, styles.artistText]}>{artist}</Text>
      {formattedBitrate ? <Text style={[styles.artistBitrate, { color: "rgba(255,255,255,0.3)" }]}>{formattedBitrate}</Text> : null}
    </View>
  );
}

function MetadataRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metadataRow}>
      <Text style={styles.metadataLabel}>{label}</Text>
      <Text numberOfLines={2} style={styles.metadataValue}>{value}</Text>
    </View>
  );
}

function SpeedSlider({ value, onChange, accentBorder }: { value: number; onChange: (speed: number) => void; accentBorder: string }) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const dragStartX = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const updateFromX = (locationX: number) => {
    const trackWidth = widthRef.current;
    if (trackWidth <= 0) return;
    const nextSpeed = playbackSpeedFromOffset(locationX, trackWidth);
    onChangeRef.current(nextSpeed);
  };

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => { dragStartX.current = event.nativeEvent.locationX; updateFromX(dragStartX.current); },
    onPanResponderMove: (_, gesture) => updateFromX(dragStartX.current + gesture.dx),
    onPanResponderRelease: () => undefined,
    onPanResponderTerminate: () => undefined,
  }), []);
  const progress = playbackSpeedProgress(value);

  return (
    <View style={styles.speedSliderContainer}>
      <View
        onLayout={(event) => { const nextWidth = event.nativeEvent.layout.width; widthRef.current = nextWidth; setWidth(nextWidth); }}
        style={[styles.speedSliderTrack, { backgroundColor: accentBorder }]}
        {...responder.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel="Velocidade de reprodução"
        accessibilityValue={{ min: 0.5, max: 2, now: normalizePlaybackSpeed(value) }}
      >
        <View style={[styles.speedSliderFill, { right: Math.max(0, width * (1 - progress)), backgroundColor: "rgba(255,255,255,0.3)" }]} />
      </View>
    </View>
  );
}

function BassIndicator({ active, color }: { active: boolean; color: string }) {
  const bars = useRef(Array.from({ length: 5 }, () => new Animated.Value(0.42))).current;

  useEffect(() => {
    if (!active) {
      bars.forEach((bar) => { bar.stopAnimation(); bar.setValue(0.42); });
      return;
    }
    const loops = bars.map((bar, index) => Animated.loop(
      Animated.sequence([
        Animated.timing(bar, { toValue: index % 2 === 0 ? 1 : 0.68, duration: 180 + index * 24, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(bar, { toValue: index % 2 === 0 ? 0.48 : 0.9, duration: 220 + index * 18, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    ));
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [active, bars]);

  if (!active) return null;
  return (
    <View style={{ width: 24, height: 22, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2, marginLeft: 8 }} accessibilityLabel="Bass ativo">
      {bars.map((bar, index) => (
        <Animated.View key={index} style={{ width: 3, height: 18, borderRadius: 3, backgroundColor: color, transform: [{ scaleY: bar }] }} />
      ))}
    </View>
  );
}

function DeviceStatusBanner({ visible, batteryLevel, onHidden }: { visible: boolean; batteryLevel: number | null; onHidden: () => void }) {
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration: 140, useNativeDriver: true }),
      Animated.delay(2100),
      Animated.timing(opacity, { toValue: 0, duration: 260, useNativeDriver: true }),
    ]).start(({ finished }) => { if (finished) onHidden(); });
  }, [onHidden, opacity, visible]);

  if (!visible) return null;
  const percent = batteryLevel === null ? "--" : `${Math.round(Math.max(0, Math.min(1, batteryLevel)) * 100)}%`;
  return (
    <Animated.View pointerEvents="none" style={[styles.deviceStatusBanner, { opacity }]}>
      <MaterialIcons name="bluetooth" size={17} color="#fff" />
      <MaterialIcons name="headphones" size={17} color="#fff" />
      <MaterialIcons name="battery-std" size={17} color="#fff" />
      <Text style={styles.deviceStatusText}>{percent}</Text>
    </Animated.View>
  );
}

function SwipeToDeleteRow({ children, onPress, onMore }: { children: ReactNode; onPress: () => void; onMore: () => void }) {
  return (
    <View style={styles.swipeRowContainer}>
      <View style={styles.swipeRow}>
        <Pressable
          onPress={onPress}
          style={({ pressed }) => [styles.trackRow, styles.trackRowMain, pressed && { opacity: 0.65 }]}
          accessibilityLabel="Toque para reproduzir"
        >
          {children}
        </Pressable>
        <Pressable onPress={onMore} style={({ pressed }) => [styles.moreButton, pressed && { opacity: 0.65 }]} hitSlop={8} accessibilityRole="button" accessibilityLabel="Mais opções da faixa">
          <MaterialIcons name="more-vert" size={22} color="#888" />
        </Pressable>
      </View>
    </View>
  );
}

function base64ToBytes(value: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const clean = value.replace(/[^A-Za-z0-9+/=]/g, "");
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let index = 0;
  for (const char of clean) {
    if (char === "=") break;
    const digit = alphabet.indexOf(char);
    if (digit < 0) continue;
    buffer = (buffer << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[index++] = (buffer >> bits) & 0xff;
    }
  }
  return bytes.slice(0, index);
}

function findBytes(source: Uint8Array, pattern: number[], start = 0) {
  for (let index = start; index <= source.length - pattern.length; index += 1) {
    let found = true;
    for (let offset = 0; offset < pattern.length; offset += 1) {
      if (source[index + offset] !== pattern[offset]) { found = false; break; }
    }
    if (found) return index;
  }
  return -1;
}

function coverCacheKey(uri: string) {
  let hash = 2166136261;
  for (let index = 0; index < uri.length; index += 1) {
    hash ^= uri.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${Math.abs(hash >>> 0)}-${uri.length}`;
}

function bytesToBase64(bytes: Uint8Array) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    output += alphabet[first >> 2];
    output += alphabet[((first & 3) << 4) | (second === undefined ? 0 : second >> 4)];
    output += second === undefined ? "=" : alphabet[((second & 15) << 2) | (third === undefined ? 0 : third >> 6)];
    output += third === undefined ? "=" : alphabet[third & 63];
  }
  return output;
}

async function readEmbeddedCover(uri?: string) {
  if (!uri || Platform.OS === "web") return undefined;
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    const bytes = base64ToBytes(base64);
    const tagStart = findBytes(bytes, [0x49, 0x44, 0x33], 0);
    if (tagStart < 0 || bytes.length < tagStart + 10) return undefined;
    const version = bytes[tagStart + 3];
    if (version < 2 || version > 4) return undefined;
    const headerSize = version === 2 ? 6 : 10;
    let offset = tagStart + headerSize;
    const tagSize = version === 4
      ? ((bytes[tagStart + 6] & 0x7f) << 21) | ((bytes[tagStart + 7] & 0x7f) << 14) | ((bytes[tagStart + 8] & 0x7f) << 7) | (bytes[tagStart + 9] & 0x7f)
      : ((bytes[tagStart + 6] & 0x7f) << 21) | ((bytes[tagStart + 7] & 0x7f) << 14) | ((bytes[tagStart + 8] & 0x7f) << 7) | (bytes[tagStart + 9] & 0x7f);
    const tagEnd = Math.min(bytes.length, tagStart + 10 + tagSize);
    while (offset + headerSize < tagEnd) {
      const idLength = version === 2 ? 3 : 4;
      const frameId = String.fromCharCode(...bytes.slice(offset, offset + idLength));
      const frameSize = version === 2
        ? (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5]
        : version === 4
          ? ((bytes[offset + 4] & 0x7f) << 21) | ((bytes[offset + 5] & 0x7f) << 14) | ((bytes[offset + 6] & 0x7f) << 7) | (bytes[offset + 7] & 0x7f)
          : (bytes[offset + 4] << 24) | (bytes[offset + 5] << 16) | (bytes[offset + 6] << 8) | bytes[offset + 7];
      if (!frameId.trim() || frameSize <= 0) break;
      const frameStart = offset + headerSize;
      const frameEnd = Math.min(tagEnd, frameStart + frameSize);
      const isPicture = frameId === "APIC" || frameId === "PIC";
      if (isPicture && frameEnd > frameStart + 5) {
        const payload = bytes.slice(frameStart, frameEnd);
        const jpegStart = findBytes(payload, [0xff, 0xd8, 0xff]);
        const pngStart = findBytes(payload, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        const imageStart = jpegStart >= 0 ? jpegStart : pngStart;
        if (imageStart >= 0 && FileSystem.cacheDirectory) {
          const extension = jpegStart >= 0 ? "jpg" : "png";
          const coverPath = `${FileSystem.cacheDirectory}one-cover-${coverCacheKey(uri)}-${imageStart}.${extension}`;
          await FileSystem.writeAsStringAsync(coverPath, bytesToBase64(payload.slice(imageStart)), { encoding: FileSystem.EncodingType.Base64 });
          return coverPath;
        }
      }
      offset = frameEnd;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function decodeId3Text(bytes: Uint8Array) {
  if (!bytes.length) return "";
  const encoding = bytes[0];
  const payload = bytes.slice(1);
  if (encoding === 1 || encoding === 2) {
    let offset = 0;
    let littleEndian = encoding === 1;
    if (payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe) { littleEndian = true; offset = 2; }
    else if (payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff) { littleEndian = false; offset = 2; }
    let output = "";
    for (let index = offset; index + 1 < payload.length; index += 2) {
      const code = littleEndian ? payload[index] | (payload[index + 1] << 8) : (payload[index] << 8) | payload[index + 1];
      if (code === 0) break;
      output += String.fromCharCode(code);
    }
    return output.trim();
  }
  if (encoding === 3) {
    try {
      return decodeURIComponent(Array.from(payload).map((value) => `%${value.toString(16).padStart(2, "0")}`).join("")).split("\0")[0].trim();
    } catch {
      return Array.from(payload).map((value) => String.fromCharCode(value)).join("").split("\0")[0].trim();
    }
  }
  return Array.from(payload).map((value) => String.fromCharCode(value)).join("").split("\0")[0].trim();
}

type EmbeddedAudioMetadata = {
  title?: string;
  artist?: string;
  album?: string;
  coverUri?: string;
  dominantColor?: string;
  bitrate?: string | number;
};

function bitrateToMbps(value?: string | number) {
  const bitsPerSecond = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(bitsPerSecond) || bitsPerSecond <= 0) return undefined;
  return Math.round((bitsPerSecond / 1_000_000) * 1000) / 1000;
}

function formatBitrateK(value?: number) {
  if (!value || value <= 0) return undefined;
  const kilobitsPerSecond = Math.round(value * 1000);
  return `${kilobitsPerSecond}K`;
}

async function readEmbeddedAudioMetadata(uri?: string): Promise<EmbeddedAudioMetadata | undefined> {
  if (!uri || Platform.OS === "web") return undefined;
  let nativeMetadata: EmbeddedAudioMetadata | undefined;
  if (Platform.OS === "android") {
    try {
      const nativeReader = NativeModules.OneAudioMetadata as {
        getMetadata?: (sourceUri: string) => Promise<EmbeddedAudioMetadata>;
      } | undefined;
      if (nativeReader?.getMetadata) {
        nativeMetadata = (await nativeReader.getMetadata(uri)) ?? undefined;
        if (nativeMetadata?.artist || nativeMetadata?.title || nativeMetadata?.album || nativeMetadata?.coverUri || nativeMetadata?.dominantColor || nativeMetadata?.bitrate) return nativeMetadata;
      }
    } catch {
      // Expo Go e builds antigas podem não conter o módulo nativo.
    }
  }
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    const bytes = base64ToBytes(base64);
    const tagStart = findBytes(bytes, [0x49, 0x44, 0x33], 0);
    if (tagStart < 0 || bytes.length < tagStart + 10) return undefined;
    const version = bytes[tagStart + 3];
    if (version < 2 || version > 4) return undefined;
    const headerSize = version === 2 ? 6 : 10;
    const tagSize = ((bytes[tagStart + 6] & 0x7f) << 21) | ((bytes[tagStart + 7] & 0x7f) << 14) | ((bytes[tagStart + 8] & 0x7f) << 7) | (bytes[tagStart + 9] & 0x7f);
    const tagEnd = Math.min(bytes.length, tagStart + 10 + tagSize);
    let artist = "";
    let title = "";
    let album = "";
    let offset = tagStart + headerSize;
    while (offset + headerSize <= tagEnd) {
      const idLength = version === 2 ? 3 : 4;
      const frameId = String.fromCharCode(...bytes.slice(offset, offset + idLength));
      const frameSize = version === 2
        ? (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5]
        : version === 4
          ? ((bytes[offset + 4] & 0x7f) << 21) | ((bytes[offset + 5] & 0x7f) << 14) | ((bytes[offset + 6] & 0x7f) << 7) | (bytes[offset + 7] & 0x7f)
          : (bytes[offset + 4] << 24) | (bytes[offset + 5] << 16) | (bytes[offset + 6] << 8) | bytes[offset + 7];
      if (!frameId.trim() || frameSize <= 0) break;
      const frameStart = offset + headerSize;
      const frameEnd = Math.min(tagEnd, frameStart + frameSize);
      if (frameEnd > frameStart && (frameId === "TPE1" || frameId === "TP1" || frameId === "TIT2" || frameId === "TT2" || frameId === "TALB" || frameId === "TAL")) {
        const value = decodeId3Text(bytes.slice(frameStart, frameEnd));
        if (frameId === "TPE1" || frameId === "TP1") artist = value;
        if (frameId === "TIT2" || frameId === "TT2") title = value;
        if (frameId === "TALB" || frameId === "TAL") album = value;
      }
      offset = frameEnd;
      if (artist && title && album) break;
    }
    if (artist || title || album) return { ...nativeMetadata, artist: artist || nativeMetadata?.artist, title: title || nativeMetadata?.title, album: album || nativeMetadata?.album };
    const legacyStart = findBytes(bytes, [0x54, 0x41, 0x47], Math.max(0, bytes.length - 256));
    if (legacyStart >= 0 && legacyStart + 128 <= bytes.length) {
      const readLegacyField = (start: number, length: number) => Array.from(bytes.slice(start, start + length)).map((value) => String.fromCharCode(value)).join("").replace(/\0/g, "").trim();
      return { ...nativeMetadata, title: readLegacyField(legacyStart + 3, 30) || nativeMetadata?.title, artist: readLegacyField(legacyStart + 33, 30) || nativeMetadata?.artist, album: readLegacyField(legacyStart + 63, 30) || nativeMetadata?.album };
    }
  } catch {
    return nativeMetadata;
  }
  return nativeMetadata;
}

function cleanTrackTitle(value: string) {
  return value
    .trim()
    .replace(/\s*\.(?:mp3|wav|flac|m4a|aac|ogg|opus)$/i, "")
    .trim();
}

function parseTrackMetadata(filename: string, metadataArtist?: string, metadataTitle?: string) {
  const clean = cleanTrackTitle(filename.replace(/\s*\((?:MP3|WAV|FLAC)[^)]*\)/gi, ""));
  if (metadataArtist?.trim() || metadataTitle?.trim()) {
    return {
      title: cleanTrackTitle(metadataTitle || clean),
      artist: metadataArtist?.trim() || "Artista desconhecido",
    };
  }
  const separator = clean.match(/\s[-–—]\s/);
  if (separator?.index !== undefined) {
    return { title: clean.slice(separator.index + separator[0].length).trim(), artist: clean.slice(0, separator.index).trim() };
  }
  return { title: clean, artist: "Artista desconhecido" };
}

function Logo({ size = 42 }: { size?: number }) {
  return <Image source={USER_LOGO} style={{ width: size, height: size, borderRadius: size / 2 }} />;
}

function ShareExternalIcon({ color }: { color: string }) {
  return (
    <Svg width={25} height={25} viewBox="0 0 24 24" fill="none" pointerEvents="none">
      <Path d="M9 4H6.5A2.5 2.5 0 0 0 4 6.5V17.5A2.5 2.5 0 0 0 6.5 20H17.5A2.5 2.5 0 0 0 20 17.5V15" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M13 4H20V11" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M20 4L10 14" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ShuffleModeIcon({ color }: { color: string }) {
  return (
    <Svg width={30} height={30} viewBox="0 0 30 30" fill="none" pointerEvents="none">
      <Path d="M3.8 8H6.3C8.2 8 9.7 8.9 10.9 10.4L19.1 19.6C20.3 21.1 21.8 22 23.7 22H26.2" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M3.8 22H6.3C8.2 22 9.7 21.1 10.9 19.6L19.1 10.4C20.3 8.9 21.8 8 23.7 8H26.2" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M22.2 4.7L26.2 8L22.2 11.3Z" fill={color} stroke={color} strokeWidth={0.7} strokeLinejoin="round" />
      <Path d="M22.2 18.7L26.2 22L22.2 25.3Z" fill={color} stroke={color} strokeWidth={0.7} strokeLinejoin="round" />
    </Svg>
  );
}

function RepeatModeIcon({ once, color }: { once: boolean; color: string }) {
  return (
    <View style={styles.repeatIcon} pointerEvents="none">
      <Svg width={30} height={30} viewBox="0 0 42 42" fill="none">
        <Path d="M15 8H28.5C33.8 8 37.5 11.8 37.5 17V25C37.5 30.2 33.8 34 28.5 34H14" stroke={color} strokeWidth={2.7} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M14 27.5L7.5 34L14 40.5" stroke={color} strokeWidth={2.7} strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M15 8C11.1 8 8.5 10.8 8.5 14.5V20" stroke={color} strokeWidth={2.7} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      {once && <Text style={[styles.repeatOneBadge, { color }]}>1</Text>}
    </View>
  );
}

function DynamicWallpaper({ imageUrl }: { imageUrl?: string }) {
  const resolvedImageUrl = resolveWallpaperUrl(imageUrl, getApiBaseUrl());
  const wallpaperSource = resolvedImageUrl ? { uri: resolvedImageUrl } : WALLPAPER_FALLBACK_ASSET;
  const lightDrift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(lightDrift, {
          toValue: 1,
          duration: WALLPAPER_DRIFT.forwardDuration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(lightDrift, {
          toValue: 0,
          duration: WALLPAPER_DRIFT.reverseDuration,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );

    animation.start();
    return () => animation.stop();
  }, [lightDrift]);

  const lightTransform = {
    transform: [
      {
        translateX: lightDrift.interpolate({ inputRange: [0, 1], outputRange: WALLPAPER_DRIFT.translateX }),
      },
      {
        translateY: lightDrift.interpolate({ inputRange: [0, 1], outputRange: WALLPAPER_DRIFT.translateY }),
      },
      {
        scale: lightDrift.interpolate({ inputRange: [0, 1], outputRange: WALLPAPER_DRIFT.scale }),
      },
    ],
  };

  return (
    <View pointerEvents="none" style={styles.wallpaperContainer}>
      <View style={styles.wallpaperBase} />
      <Animated.Image source={wallpaperSource} style={[styles.wallpaperLights, lightTransform]} resizeMode="cover" />
      <View style={styles.wallpaperShade} />
    </View>
  );
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { height: windowHeight } = useWindowDimensions();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"library" | "favorites">("library");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const miniPlayerOffset = useRef(new Animated.Value(0)).current;
  const [selectedWallpaperId, setSelectedWallpaperId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isLandscape, setIsLandscape] = useState(false);
  // O fundo do Modal ocupa toda a tela; somente a capa recebe um recuo manual
  // para continuar visualmente afastada da câmera/notch.
  const playerTopInset = isLandscape ? 10 : 56;
  const landscapeCoverSize = Math.max(136, Math.min(210, Math.floor((windowHeight - 170) * 0.7)));
  const [backgroundPlayback, setBackgroundPlayback] = useState(false);
  const [localVideos, setLocalVideos] = useState<LocalVideo[]>([]);
  const [playMode, setPlayMode] = useState<PlaybackMode>("off");
  const [shuffleEnabled, setShuffleEnabled] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [resumeStateLoaded, setResumeStateLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [speedOptionsOpen, setSpeedOptionsOpen] = useState(false);
  const [infoExpanded, setInfoExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [seekPreviewTime, setSeekPreviewTime] = useState<number | null>(null);
  const [seekActive, setSeekActive] = useState(false);
  const [hiddenTrackIds, setHiddenTrackIds] = useState<string[]>([]);
  const [deviceBannerVisible, setDeviceBannerVisible] = useState(false);
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const audioPlayer = useAudioPlayer();
  const status = useAudioPlayerStatus(audioPlayer);
  const wallpapersQuery = trpc.wallpapers.list.useQuery(undefined, { staleTime: 5 * 60 * 1000 });
  const selectedWallpaper = useMemo(() => {
    const wallpapers = wallpapersQuery.data ?? [];
    return wallpapers.find((wallpaper) => wallpaper.id === selectedWallpaperId) ?? wallpapers[0];
  }, [selectedWallpaperId, wallpapersQuery.data]);
  const wallpaperTheme = useMemo(() => getWallpaperTheme(selectedWallpaper?.themeColor), [selectedWallpaper?.themeColor]);

  useEffect(() => {
    Animated.timing(miniPlayerOffset, {
      toValue: actionTrack ? 96 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [actionTrack, miniPlayerOffset]);

  useEffect(() => {
    setSpeedOptionsOpen(false);
    setInfoExpanded(false);
  }, [actionTrack?.id]);

  const localVideo = activeTrack ? findMatchingVideo(activeTrack, localVideos) : undefined;
  const localVideoPlayer = useVideoPlayer(localVideo?.uri ?? null, (player) => {
    player.muted = true;
    player.staysActiveInBackground = false;
    player.timeUpdateEventInterval = 0.1;
  });
  const coverRotation = useRef(new Animated.Value(0)).current;
  const endHandled = useRef(false);
  const coverScanId = useRef(0);
  const statusRef = useRef(status);
  const activeTrackRef = useRef(activeTrack);
  const playbackSpeedRef = useRef(playbackSpeed);
  const hiddenTrackIdsRef = useRef(hiddenTrackIds);
  const backgroundPlaybackRef = useRef(backgroundPlayback);
  const preloadCoversRef = useRef<(items: Track[]) => void>(() => undefined);
  const playTrackRef = useRef<(track: Track, options?: PlayTrackOptions) => void>(() => undefined);
  const playbackResumeRef = useRef<PlaybackResume | null>(null);
  const lastResumeSaveAtRef = useRef(0);
  const restoredPlaybackRef = useRef(false);
  const localVideoPlayerRef = useRef<VideoPlayer | null>(null);
  const videoManualPlayback = useRef(false);
  localVideoPlayerRef.current = localVideoPlayer;
  statusRef.current = status;
  backgroundPlaybackRef.current = backgroundPlayback;
  activeTrackRef.current = activeTrack;
  playbackSpeedRef.current = playbackSpeed;
  hiddenTrackIdsRef.current = hiddenTrackIds;

  useEffect(() => {
    if (Platform.OS === "web") {
      setIsLandscape(false);
      return;
    }
    let cancelled = false;
    const updateOrientation = (orientation: ScreenOrientation.Orientation) => {
      if (!cancelled) setIsLandscape(orientation === ScreenOrientation.Orientation.LANDSCAPE_LEFT || orientation === ScreenOrientation.Orientation.LANDSCAPE_RIGHT);
    };
    void ScreenOrientation.getOrientationAsync().then(updateOrientation).catch(() => undefined);
    const subscription = ScreenOrientation.addOrientationChangeListener((event) => updateOrientation(event.orientationInfo.orientation));
    return () => {
      cancelled = true;
      ScreenOrientation.removeOrientationChangeListener(subscription);
    };
  }, []);

  useFocusEffect(useCallback(() => {
    let active = true;
    void AsyncStorage.getItem("one.selectedWallpaper.v1").then((stored) => {
      if (!active || !stored) return;
      try {
        const parsed = JSON.parse(stored) as { id?: string } | string;
        setSelectedWallpaperId(typeof parsed === "string" ? parsed : parsed.id ?? null);
      } catch {
        setSelectedWallpaperId(stored);
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, []));

  useEffect(() => {
    AsyncStorage.getItem("one.hiddenTrackIds.v1").then((stored) => {
      if (!stored) return;
      try { setHiddenTrackIds(JSON.parse(stored) as string[]); } catch { /* cache inválido é ignorado */ }
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    void AsyncStorage.setItem("one.hiddenTrackIds.v1", JSON.stringify(hiddenTrackIds)).catch(() => undefined);
  }, [hiddenTrackIds]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let mounted = true;
    void Battery.getBatteryLevelAsync().then((level) => { if (mounted) setBatteryLevel(level); }).catch(() => undefined);
    const levelSubscription = Battery.addBatteryLevelListener(({ batteryLevel: level }) => setBatteryLevel(level));
    return () => { mounted = false; levelSubscription.remove(); };
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const eventNames = ["audioRouteChanged", "headsetConnectionChanged", "bluetoothAudioConnected"];
    const subscriptions = eventNames.map((eventName) => DeviceEventEmitter.addListener(eventName, (event: { connected?: boolean } | undefined) => {
      if (event?.connected === false) return;
      setDeviceBannerVisible(true);
    }));
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: backgroundPlayback,
      interruptionMode: "doNotMix",
      interruptionModeAndroid: "doNotMix",
    }).catch(() => undefined);
    localVideoPlayer.staysActiveInBackground = backgroundPlayback;
    AsyncStorage.setItem("one.backgroundPlayback", JSON.stringify(backgroundPlayback)).catch(() => undefined);
  }, [backgroundPlayback, localVideoPlayer]);

  useEffect(() => {
    if (!localVideo) {
      localVideoPlayer.pause();
      return;
    }
    const targetTime = status?.currentTime ?? 0;
    if (Math.abs(localVideoPlayer.currentTime - targetTime) > 0.18) localVideoPlayer.currentTime = targetTime;
    if (status?.playing || videoManualPlayback.current) localVideoPlayer.play();
    else localVideoPlayer.pause();
  }, [localVideo, status?.currentTime, status?.playing, localVideoPlayer]);

  function stopLocalVideo() {
    localVideoPlayer.pause();
    localVideoPlayer.currentTime = 0;
  }
  const progressWidth = useRef(1);
  const seekStartTime = useRef(0);
  const seekPreviewRef = useRef<number | null>(null);
  const mediaControlRef = useRef<typeof import("expo-media-control") | null>(null);
  const removeMediaListenerRef = useRef<(() => void) | null>(null);
  const togglePlayRef = useRef<() => void>(() => undefined);
  const skipRef = useRef<(direction: 1 | -1) => void>(() => undefined);
  const toggleFavoriteRef = useRef<() => void>(() => undefined);
  const toggleShuffleRef = useRef<() => void>(() => undefined);
  const seekFromMediaControlRef = useRef<(position: number) => void>(() => undefined);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    AsyncStorage.getItem("one.localVideoCache.v1").then((stored) => {
      if (!stored) return;
      try { setLocalVideos(JSON.parse(stored) as LocalVideo[]); } catch { /* cache inválido é ignorado */ }
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem("one.favorites"),
      AsyncStorage.getItem("one.playbackSettings"),
      AsyncStorage.getItem("one.backgroundPlayback"),
      AsyncStorage.getItem("one.playbackResume.v1"),
    ]).then(([favoriteValue, settingsValue, backgroundValue, resumeValue]) => {
      if (favoriteValue) setFavorites(JSON.parse(favoriteValue));
      if (backgroundValue) setBackgroundPlayback(JSON.parse(backgroundValue) === true);
      if (settingsValue) {
        const settings = JSON.parse(settingsValue) as { playMode?: PlaybackMode; shuffleEnabled?: boolean; playbackSpeed?: number };
        const restoredShuffle = settings.shuffleEnabled === true;
        setShuffleEnabled(restoredShuffle);
        setPlayMode(restoredShuffle ? "off" : settings.playMode === "auto" || settings.playMode === "repeat" ? settings.playMode : "off");
        setPlaybackSpeed(normalizePlaybackSpeed(settings.playbackSpeed ?? 1));
      }
      if (resumeValue) {
        const resume = JSON.parse(resumeValue) as Partial<PlaybackResume>;
        const resumePosition = typeof resume.position === "number" && Number.isFinite(resume.position) ? resume.position : null;
        if (typeof resume.trackId === "string" && resumePosition !== null) {
          const resumeSpeed = normalizePlaybackSpeed(typeof resume.speed === "number" ? resume.speed : 1);
          playbackResumeRef.current = { trackId: resume.trackId, position: Math.max(0, resumePosition), speed: resumeSpeed };
          setPlaybackSpeed(resumeSpeed);
        }
      }
      setResumeStateLoaded(true);
    }).catch(() => { setResumeStateLoaded(true); }).finally(() => setSettingsLoaded(true));
  }, []);

  useEffect(() => {
    AsyncStorage.setItem("one.favorites", JSON.stringify(favorites)).catch(() => undefined);
  }, [favorites]);

  useEffect(() => {
    if (!settingsLoaded) return;
    AsyncStorage.setItem("one.playbackSettings", JSON.stringify({ playMode, shuffleEnabled, playbackSpeed })).catch(() => undefined);
  }, [playMode, shuffleEnabled, playbackSpeed, settingsLoaded]);


  const currentPlaybackTime = status?.currentTime ?? 0;
  const currentPlaybackDuration = status?.duration ?? 0;

  const savePlaybackResume = useCallback(async () => {
    const track = activeTrackRef.current;
    const currentStatus = statusRef.current;
    if (!track || !currentStatus?.isLoaded || !Number.isFinite(currentStatus.currentTime)) return;
    const resume: PlaybackResume = {
      trackId: track.id,
      position: Math.max(0, currentStatus.currentTime),
      speed: normalizePlaybackSpeed(playbackSpeedRef.current),
    };
    playbackResumeRef.current = resume;
    lastResumeSaveAtRef.current = Date.now();
    await AsyncStorage.setItem("one.playbackResume.v1", JSON.stringify(resume)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!activeTrack?.id || !status?.isLoaded) return;
    const interval = setInterval(() => {
      void savePlaybackResume();
    }, 5000);
    return () => clearInterval(interval);
  }, [activeTrack?.id, savePlaybackResume, status?.isLoaded]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background" || nextState === "inactive") void savePlaybackResume();
    });
    return () => {
      subscription.remove();
      void savePlaybackResume();
    };
  }, [savePlaybackResume]);

  useEffect(() => {
    if (!resumeStateLoaded || restoredPlaybackRef.current || tracks.length === 0) return;
    const resumeTrackId = playbackResumeRef.current?.trackId;
    const resumeTrack = resumeTrackId && !hiddenTrackIdsRef.current.includes(resumeTrackId)
      ? tracks.find((track) => track.id === resumeTrackId)
      : undefined;
    if (!resumeTrack) return;
    restoredPlaybackRef.current = true;
    void playTrackRef.current(resumeTrack, { openPlayer: false, autoPlay: false });
  }, [resumeStateLoaded, tracks]);

  useEffect(() => {
    if (!activeTrack || !currentPlaybackDuration) return;
    if (currentPlaybackTime >= currentPlaybackDuration - 0.25 && !endHandled.current) {
      endHandled.current = true;
      if (playMode === "repeat") {
        playTrackRef.current(activeTrack);
      } else {
        const currentIndex = tracks.findIndex((track) => track.id === activeTrack.id);
        const hasNextTrack = shuffleEnabled
          ? tracks.length > 1
          : currentIndex >= 0 && currentIndex < tracks.length - 1;
        if (hasNextTrack) skipRef.current(1);
        else audioPlayer.pause();
      }
    }
    if (currentPlaybackTime < currentPlaybackDuration - 1) endHandled.current = false;
  }, [currentPlaybackTime, currentPlaybackDuration, activeTrack, playMode, tracks, shuffleEnabled, audioPlayer]);

  async function preloadCovers(items: Track[]) {
    const scanId = ++coverScanId.current;
    const pending = items.filter((track) => !track.coverUri && track.assetId && Platform.OS !== "web");
    const stored = await AsyncStorage.getItem("one.coverCache.v2").catch(() => null);
    let cache: Record<string, string> = {};
    try { cache = stored ? JSON.parse(stored) as Record<string, string> : {}; } catch { cache = {}; }

    for (let start = 0; start < pending.length; start += 3) {
      if (scanId !== coverScanId.current) return;
      const batch = pending.slice(start, start + 3);
      await Promise.all(batch.map(async (track) => {
        try {
          const coverUri = cache[track.id] ?? await readEmbeddedCover(track.uri);
          if (!coverUri || scanId !== coverScanId.current) return;
          cache[track.id] = coverUri;
          setTracks((current) => current.map((item) => item.id === track.id ? { ...item, coverUri } : item));
          setActiveTrack((current) => current?.id === track.id ? { ...current, coverUri } : current);
        } catch {
          // Uma faixa sem capa não interrompe o pré-carregamento das demais.
        }
      }));
      await AsyncStorage.setItem("one.coverCache.v2", JSON.stringify(cache)).catch(() => undefined);
      await new Promise<void>((resolve) => setTimeout(resolve, 24));
    }
  }

  const refreshLibrary = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    else setLoading(true);
    try {
      const testAudioAsset = Asset.fromModule(TEST_AUDIO_ASSET);
      if (Platform.OS !== "web") await testAudioAsset.downloadAsync();
      const testAudioUri = testAudioAsset.localUri ?? testAudioAsset.uri;
      const embeddedTestMetadata = await readEmbeddedAudioMetadata(testAudioUri);
      const testMetadata = parseTrackMetadata(
        "IVOXYGEN - Write My Name In Your Heart.mp3",
        "IVOXYGEN",
        "Write My Name In Your Heart",
      );
      const bundledTestTrack: Track = {
        id: TEST_TRACK_ID,
        title: testMetadata.title,
        artist: testMetadata.artist,
        uri: testAudioUri,
        duration: TEST_TRACK_DURATION,
        coverUri: embeddedTestMetadata?.coverUri ?? TEST_COVER_URI,
        dominantColor: embeddedTestMetadata?.dominantColor,
      };
      if (Platform.OS === "web") {
        setTracks([bundledTestTrack]);
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: backgroundPlaybackRef.current, interruptionMode: "doNotMix", interruptionModeAndroid: "doNotMix" });
      await APP_LOGO_ASSET.downloadAsync();
      await setIsAudioActiveAsync(true);
      const permission = await MediaLibrary.requestPermissionsAsync(false, ["audio", "video"]);
      if (!permission.granted) {
        setTracks([bundledTestTrack]);
        return;
      }
      const result = await MediaLibrary.getAssetsAsync({ first: 100, mediaType: ["audio"], sortBy: ["modificationTime"] });
      const storedCovers = await AsyncStorage.getItem("one.coverCache.v2").catch(() => null);
      let coverCache: Record<string, string> = {};
      try { coverCache = storedCovers ? JSON.parse(storedCovers) : {}; } catch { coverCache = {}; }
      const storedMetadata = await AsyncStorage.getItem("one.metadataCache.v1").catch(() => null);
      let metadataCache: Record<string, { uri: string; title: string; artist: string; album?: string; coverUri?: string; dominantColor?: string; bitrateMbps?: number }> = {};
      try { metadataCache = storedMetadata ? JSON.parse(storedMetadata) : {}; } catch { metadataCache = {}; }
      const baseTracks: Track[] = result.assets.map((asset) => {
        const metadata = parseTrackMetadata(asset.filename, (asset as unknown as { artist?: string }).artist);
        return { id: asset.id, title: metadata.title, artist: metadata.artist, uri: asset.uri, duration: asset.duration, assetId: asset.id, coverUri: coverCache[asset.id] };
      });
      const allTracks = [bundledTestTrack, ...baseTracks];
      setTracks(allTracks);
      const enrichedTracks: Track[] = [];
      for (let start = 0; start < result.assets.length; start += 8) {
        const batch = result.assets.slice(start, start + 8);
        const enriched = await Promise.all(batch.map(async (asset) => {
          const info = await MediaLibrary.getAssetInfoAsync(asset.id).catch(() => undefined);
          const localUri = info?.localUri ?? asset.uri;
          const cached = metadataCache[asset.id];
          if (cached?.uri === localUri) {
            return { id: asset.id, title: cached.title, artist: cached.artist, album: cached.album, uri: localUri, duration: asset.duration, assetId: asset.id, coverUri: cached.coverUri ?? coverCache[asset.id], dominantColor: cached.dominantColor, bitrateMbps: cached.bitrateMbps } satisfies Track;
          }
          const embedded = await readEmbeddedAudioMetadata(localUri);
          const metadata = parseTrackMetadata(asset.filename, embedded?.artist || (asset as unknown as { artist?: string }).artist, embedded?.title);
          const enrichedTrack = { id: asset.id, title: metadata.title, artist: metadata.artist, album: embedded?.album, uri: localUri, duration: asset.duration, assetId: asset.id, coverUri: embedded?.coverUri ?? coverCache[asset.id], dominantColor: embedded?.dominantColor, bitrateMbps: bitrateToMbps(embedded?.bitrate) } satisfies Track;
          metadataCache[asset.id] = { uri: localUri, title: enrichedTrack.title, artist: enrichedTrack.artist, album: enrichedTrack.album, coverUri: enrichedTrack.coverUri, dominantColor: enrichedTrack.dominantColor, bitrateMbps: enrichedTrack.bitrateMbps };
          return enrichedTrack;
        }));
        enrichedTracks.push(...enriched);
        setTracks((current) => [bundledTestTrack, ...current.slice(1).map((track) => enriched.find((item) => item.id === track.id) ?? track)]);
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      const videoResult = await MediaLibrary.getAssetsAsync({ first: 200, mediaType: ["video"], sortBy: ["modificationTime"] }).catch(() => ({ assets: [] as MediaLibrary.Asset[] }));
      const localVideos = (await Promise.all(videoResult.assets.map(async (asset) => {
        const info = await MediaLibrary.getAssetInfoAsync(asset.id).catch(() => undefined);
        const uri = info?.localUri ?? asset.uri;
        return uri ? { id: asset.id, filename: asset.filename, uri } : undefined;
      }))).filter((video): video is LocalVideo => Boolean(video));
      setLocalVideos(localVideos);
      void AsyncStorage.setItem("one.localVideoCache.v1", JSON.stringify(localVideos)).catch(() => undefined);
      void AsyncStorage.setItem("one.metadataCache.v1", JSON.stringify(metadataCache)).catch(() => undefined);
      void preloadCoversRef.current([bundledTestTrack, ...enrichedTracks]);
    } catch {
      if (!manual) setTracks([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  preloadCoversRef.current = preloadCovers;

  useEffect(() => {
    if (Platform.OS === "web") return;
    let cancelled = false;
    async function initializeMediaControls() {
      try {
        const mediaControl = await import("expo-media-control");
        if (cancelled) return;
        mediaControlRef.current = mediaControl;
        const commandWithShuffle = mediaControl.Command as typeof mediaControl.Command & { SHUFFLE: "shuffle" };
        commandWithShuffle.SHUFFLE = "shuffle";
        const shuffleCommand = commandWithShuffle.SHUFFLE as unknown as (typeof mediaControl.Command)[keyof typeof mediaControl.Command];
        await mediaControl.MediaControl.enableMediaControls({
          capabilities: [mediaControl.Command.PLAY, mediaControl.Command.PAUSE, mediaControl.Command.PREVIOUS_TRACK, mediaControl.Command.NEXT_TRACK, shuffleCommand, mediaControl.Command.SET_RATING, mediaControl.Command.SEEK],
          compactCapabilities: [mediaControl.Command.PREVIOUS_TRACK, mediaControl.Command.PLAY, mediaControl.Command.NEXT_TRACK],
          notification: { color: "#28143f", showWhenClosed: true },
        });
        if (cancelled) return;
        removeMediaListenerRef.current = mediaControl.MediaControl.addListener((event) => {
          if (event.command === mediaControl.Command.NEXT_TRACK) skipRef.current(1);
          if (event.command === mediaControl.Command.PREVIOUS_TRACK) skipRef.current(-1);
          if (event.command === mediaControl.Command.PLAY || event.command === mediaControl.Command.PAUSE) togglePlayRef.current();
          if (event.command === mediaControl.Command.SEEK) {
            const position = Number(event.data?.position);
            if (Number.isFinite(position) && position >= 0) seekFromMediaControlRef.current(position);
          }
          if (event.command === mediaControl.Command.SET_RATING) toggleFavoriteRef.current();
          if (event.command === shuffleCommand) toggleShuffleRef.current();
        });
      } catch {
        // O módulo só fica disponível após um build nativo; o Expo Go continua usando expo-audio.
      }
    }
    void initializeMediaControls();
    return () => {
      cancelled = true;
      removeMediaListenerRef.current?.();
      removeMediaListenerRef.current = null;
      void mediaControlRef.current?.MediaControl.disableMediaControls().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    coverRotation.stopAnimation();
    if (!activeTrack?.id || !status?.playing) return;
    const loop = Animated.loop(
      Animated.timing(coverRotation, { toValue: 1, duration: 30000, easing: Easing.linear, useNativeDriver: true }),
      { resetBeforeIteration: true },
    );
    loop.start();
    return () => {
      loop.stop();
      coverRotation.stopAnimation();
    };
  }, [activeTrack?.id, status?.playing, coverRotation]);

  const visibleTracks = useMemo(() => {
    const availableTracks = tracks.filter((track) => !hiddenTrackIds.includes(track.id));
    const source = activeTab === "favorites" ? availableTracks.filter((track) => favorites.includes(track.id)) : availableTracks;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return source;
    return source.filter((track) => `${track.title} ${track.artist}`.toLowerCase().includes(query));
  }, [activeTab, favorites, hiddenTrackIds, tracks, searchQuery]);
  const hideDeviceBanner = useCallback(() => setDeviceBannerVisible(false), []);
  const swipeResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderRelease: (_, gesture) => {
      if (Math.abs(gesture.dx) < 70) return;
      if (gesture.dx < 0) setActiveTab("favorites");
      if (gesture.dx > 0) setActiveTab("library");
    },
  }), []);

  function toggleFavorite(id: string) {
    setFavorites((items) => items.includes(id) ? items.filter((item) => item !== id) : [...items, id]);
  }

  function removeTrackFromLibrary(track: Track) {
    setActionTrack(null);
    setHiddenTrackIds((items) => items.includes(track.id) ? items : [...items, track.id]);
    setFavorites((items) => items.filter((id) => id !== track.id));
    if (activeTrack?.id === track.id) {
      audioPlayer.pause();
      stopLocalVideo();
      setActiveTrack(null);
      setIsExpanded(false);
    }
  }

  async function shareTrack(track: Track) {
    try {
      await Share.share({
        title: track.title,
        message: `${track.title} — ${track.artist}`,
      });
    } catch {
      // Cancelamentos do painel nativo não devem interromper o player.
    }
  }

  async function playTrack(track: Track, options: PlayTrackOptions = {}) {
    try {
      const savedResume = playbackResumeRef.current?.trackId === track.id ? playbackResumeRef.current : null;
      const targetSpeed = normalizePlaybackSpeed(savedResume?.speed ?? playbackSpeedRef.current);
      // Assets can expose a content URI before MediaLibrary resolves the local file.
      // Resolve it on demand so a freshly scanned track is playable on the first tap.
      let uri = track.uri;
      if (Platform.OS !== "web" && track.assetId) {
        const info = await MediaLibrary.getAssetInfoAsync(track.assetId).catch(() => undefined);
        uri = info?.localUri ?? uri;
      }
      if (!uri) return;
      const nextTrack = { ...track, uri };
      const coverPromise = track.coverUri ? Promise.resolve(track.coverUri) : readEmbeddedCover(uri);

      // Replace the source first, then explicitly start it. Do not seek before the
      // native player has accepted the new source because that can leave Android paused.
      stopLocalVideo();
      videoManualPlayback.current = false;
      audioPlayer.pause();
      audioPlayer.replace({ uri });
      // `replace` is synchronous, but Android may need a short prepare window
      // before ExoPlayer can start the new source. Playing too early can leave it
      // paused without throwing an error.
      for (let attempt = 0; attempt < 30 && !audioPlayer.isLoaded; attempt += 1) {
        await new Promise<void>((resolve) => setTimeout(resolve, 50));
      }
      coverRotation.stopAnimation();
      coverRotation.setValue(0);
      setActiveTrack(nextTrack);
      endHandled.current = false;
      setPlaybackSpeed(targetSpeed);
      audioPlayer.setPlaybackRate(targetSpeed);
      if (savedResume && savedResume.position > 0.5) {
        const duration = audioPlayer.duration || nextTrack.duration || 0;
        const resumePosition = duration > 1 ? Math.min(savedResume.position, Math.max(0, duration - 0.05)) : savedResume.position;
        await audioPlayer.seekTo(resumePosition).catch(() => undefined);
      }
      if (options.openPlayer !== false) setIsExpanded(true);
      if (options.autoPlay !== false) audioPlayer.play();

      const coverUri = await coverPromise;
      if (coverUri) {
        setActiveTrack((current) => current?.id === track.id ? { ...current, coverUri } : current);
        setTracks((current) => current.map((item) => item.id === track.id ? { ...item, coverUri } : item));
      }
    } catch {
      if (track.uri) {
        setActiveTrack(track);
        if (options.openPlayer !== false) setIsExpanded(true);
        if (options.autoPlay !== false) audioPlayer.play();
      }
    }
  }

  function applyPlaybackSpeed(speed: number) {
    const nextSpeed = normalizePlaybackSpeed(speed);
    playbackSpeedRef.current = nextSpeed;
    setPlaybackSpeed(nextSpeed);
    if (statusRef.current?.isLoaded) audioPlayer.setPlaybackRate(nextSpeed);
  }

  useEffect(() => {
    if (!activeTrack || Platform.OS === "web" || !status?.isLoaded) return;
    const artworkUrl = activeTrack.coverUri ?? APP_LOGO_URI;
    try {
      // expo-media-control é a única fonte da notificação de mídia. Não usamos
      // setActiveForLockScreen/updateLockScreenMetadata do expo-audio aqui,
      // pois eles podem criar uma segunda notificação no Android.
      const mediaControl = mediaControlRef.current;
      if (mediaControl) {
        void mediaControl.MediaControl.updateMetadata({
          title: activeTrack.title,
          artist: activeTrack.artist,
          album: "one",
          artwork: { uri: artworkUrl },
          duration: currentPlaybackDuration || activeTrack.duration || 0,
          color: "#28143f",
          colorized: true,
          elapsedTime: currentPlaybackTime || 0,
        }).catch(() => undefined);
        void mediaControl.MediaControl.updatePlaybackState(
          status.playing ? mediaControl.PlaybackState.PLAYING : mediaControl.PlaybackState.PAUSED,
          currentPlaybackTime || 0,
          status.playing ? 1 : 0,
        ).catch(() => undefined);
      }
    } catch {
      // A sessão de mídia pode ainda não estar disponível no Web ou no Expo Go.
    }
  }, [activeTrack, activeTrack?.id, activeTrack?.title, activeTrack?.artist, activeTrack?.coverUri, currentPlaybackTime, currentPlaybackDuration, status?.isLoaded, status?.playing, audioPlayer]);

  useEffect(() => {
    seekFromMediaControlRef.current = (position) => {
      const duration = statusRef.current?.duration ?? 0;
      const safePosition = duration > 0 ? Math.min(position, Math.max(0, duration - 0.05)) : position;
      audioPlayer.seekTo(Math.max(0, safePosition));
    };
    return () => {
      seekFromMediaControlRef.current = () => undefined;
    };
  }, [audioPlayer]);

  function togglePlay() {
    if (!activeTrack) return;
    if (status?.playing) {
      audioPlayer.pause();
    } else {
      if (status?.duration > 0 && status.currentTime >= status.duration - 0.25) {
        audioPlayer.seekTo(0);
      }
      stopLocalVideo();
      videoManualPlayback.current = false;
      audioPlayer.play();
    }
  }

  const seekResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => {
      const duration = statusRef.current?.duration || activeTrack?.duration || 0;
      const locationX = event.nativeEvent.locationX ?? 0;
      const tappedTime = duration && progressWidth.current ? Math.max(0, Math.min(duration, (locationX / progressWidth.current) * duration)) : 0;
      seekStartTime.current = tappedTime;
      seekPreviewRef.current = tappedTime;
      setSeekActive(true);
      setSeekPreviewTime(tappedTime);
    },
    onPanResponderMove: (_, gesture) => {
      const duration = statusRef.current?.duration || activeTrack?.duration || 0;
      if (!duration || !progressWidth.current) return;
      const nextTime = Math.max(0, Math.min(duration, seekStartTime.current + (gesture.dx / progressWidth.current) * duration));
      seekPreviewRef.current = nextTime;
      setSeekPreviewTime(nextTime);
    },
    onPanResponderRelease: () => {
      const finalTime = seekPreviewRef.current;
      if (finalTime !== null) {
        audioPlayer.seekTo(finalTime);
        if (localVideo && Math.abs(localVideoPlayer.currentTime - finalTime) > 0.08) localVideoPlayer.currentTime = finalTime;
      }
      seekStartTime.current = finalTime ?? statusRef.current?.currentTime ?? seekStartTime.current;
      seekPreviewRef.current = null;
      setSeekPreviewTime(null);
      setSeekActive(false);
    },
    onPanResponderTerminate: () => {
      const finalTime = seekPreviewRef.current;
      if (finalTime !== null) {
        audioPlayer.seekTo(finalTime);
        if (localVideo && Math.abs(localVideoPlayer.currentTime - finalTime) > 0.08) localVideoPlayer.currentTime = finalTime;
      }
      seekStartTime.current = finalTime ?? statusRef.current?.currentTime ?? seekStartTime.current;
      seekPreviewRef.current = null;
      setSeekPreviewTime(null);
      setSeekActive(false);
    },
  }), [activeTrack?.duration, audioPlayer, localVideo, localVideoPlayer]);

  function skip(direction: 1 | -1) {
    if (!activeTrack || tracks.length === 0) return;
    const index = tracks.findIndex((track) => track.id === activeTrack.id);
    let nextIndex = index + direction;
    if (shuffleEnabled && tracks.length > 1) {
      const candidates = tracks.filter((track) => track.id !== activeTrack.id);
      nextIndex = tracks.findIndex((track) => track.id === candidates[Math.floor(Math.random() * candidates.length)]?.id);
    }
    if (nextIndex < 0) nextIndex = tracks.length - 1;
    if (nextIndex >= tracks.length) nextIndex = 0;
    playTrack(tracks[nextIndex]);
  }

  function toggleShuffle() {
    setShuffleEnabled((enabled) => {
      const nextEnabled = !enabled;
      if (nextEnabled && activeTrack && tracks.length > 1) {
        const candidates = tracks.filter((track) => track.id !== activeTrack.id);
        const randomTrack = candidates[Math.floor(Math.random() * candidates.length)];
        if (randomTrack) void playTrack(randomTrack);
      }
      return nextEnabled;
    });
  }

  function cycleRepeatMode() {
    setPlayMode((mode) => {
      if (mode === "off") return "auto";
      if (mode === "auto") return "repeat";
      return "off";
    });
  }

  playTrackRef.current = playTrack;
  togglePlayRef.current = togglePlay;
  skipRef.current = skip;
  toggleFavoriteRef.current = () => {
    if (activeTrack) toggleFavorite(activeTrack.id);
  };
  toggleShuffleRef.current = toggleShuffle;

  const spin = coverRotation.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const activeCover = activeTrack?.coverUri ? { uri: activeTrack.coverUri } : USER_LOGO;
  const modeAccent = wallpaperTheme.accent;
  const shuffleIconColor = shuffleEnabled ? wallpaperTheme.accentText : "#fff";
  const repeatIconColor = playMode === "repeat" ? wallpaperTheme.accentText : playMode === "auto" ? lightenHex(modeAccent, 0.2) : "#fff";
  const progressDuration = status?.duration || activeTrack?.duration || 1;
  const displayedCurrentTime = seekPreviewTime ?? status?.currentTime ?? 0;
  const progressPercent = Math.max(0, Math.min(100, (displayedCurrentTime / progressDuration) * 100));

  return (
    <ScreenContainer edges={["top", "bottom", "left", "right"]} containerClassName="bg-black">
        <View style={styles.screen} {...swipeResponder.panHandlers}>
          <DynamicWallpaper imageUrl={selectedWallpaper?.imageUrl} />
          <View style={styles.header}>
          <View style={styles.brand}><Logo size={38} /><Text style={styles.brandName}>one</Text></View>
          <View style={styles.headerActions}>
            {searchOpen ? (
              <View style={[styles.searchBox, { backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }]}>
                <Pressable onPress={() => setSearchOpen(false)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Fechar pesquisa">
                  <MaterialIcons name="search" size={19} color={wallpaperTheme.accentText} />
                </Pressable>
                <TextInput
                  autoFocus
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  onBlur={() => setSearchOpen(false)}
                  style={styles.searchInput}
                  accessibilityLabel="Pesquisar músicas"
                  returnKeyType="search"
                />
              </View>
            ) : (
                              <Pressable onPress={() => setSearchOpen(true)} style={({ pressed }) => [styles.searchButton, { backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }, pressed && { opacity: 0.65 }]} hitSlop={8} accessibilityRole="button" accessibilityLabel="Abrir pesquisa">
                <MaterialIcons name="search" size={21} color={wallpaperTheme.accentText} />

              </Pressable>
            )}
            <Pressable onPress={() => router.push("/settings")} style={({ pressed }) => [styles.settingsButton, { backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }, pressed && { opacity: 0.65 }]} hitSlop={8} accessibilityRole="button" accessibilityLabel="Abrir configurações">
              <MaterialIcons name="settings" size={20} color={wallpaperTheme.accentText} />
            </Pressable>
          </View>
        </View>
                  <View style={styles.tabHeading}>
          <Pressable onPress={() => setActiveTab("library")}><Text style={[styles.heading, activeTab === "library" && styles.headingActive, activeTab === "library" && { color: wallpaperTheme.accentText }]}>Faixas</Text></Pressable>

        </View>
        <DeviceStatusBanner visible={deviceBannerVisible} batteryLevel={batteryLevel} onHidden={hideDeviceBanner} />
        {loading ? <ActivityIndicator color="#fff" style={styles.loader} /> : visibleTracks.length === 0 ? (
          <View style={styles.empty}><Logo size={148} /><Text style={styles.emptyText}>Nenhuma favorita.</Text></View>
        ) : (
          <FlatList
            data={visibleTracks}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshLibrary(true)} tintColor={wallpaperTheme.accentText} colors={[wallpaperTheme.accentText]} />}
            renderItem={({ item }) => (
              <SwipeToDeleteRow onPress={() => playTrack(item)} onMore={() => setActionTrack(item)}>
                <View style={styles.trackThumb}>{item.coverUri ? <Image source={{ uri: item.coverUri }} style={styles.trackThumbImage} resizeMode="cover" /> : <MaterialIcons name={activeTrack?.id === item.id && status?.playing ? "equalizer" : "play-arrow"} size={19} color="#fff" />}</View>
                <View style={styles.trackInfo}><Text numberOfLines={1} style={styles.trackTitle}>{item.title}</Text><ArtistLabel artist={item.artist} bitrateMbps={item.bitrateMbps} style={styles.trackArtist} /></View><BassIndicator active={activeTrack?.id === item.id && !!status?.playing} color={wallpaperTheme.accentText} />
              </SwipeToDeleteRow>
            )}
          />
        )}
        {activeTrack && (
          <Animated.View
            style={[styles.miniPlayer, { bottom: 34, backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }, { transform: [{ translateY: miniPlayerOffset }] }]}
          >
            <Pressable
              onPress={() => setIsExpanded(true)}
              style={styles.miniPlayerContent}
              accessibilityRole="button"
              accessibilityLabel="Abrir player da faixa atual"
            >
              <Animated.View style={[styles.miniCover, { transform: [{ rotate: spin }] }]}>
                <Image source={activeCover} style={styles.miniCoverImage} resizeMode="cover" />
              </Animated.View>
              <View style={styles.miniInfo}>
                <Text numberOfLines={1} style={styles.miniTitle}>{activeTrack.title}</Text>
                <ArtistLabel artist={activeTrack.artist} bitrateMbps={activeTrack.bitrateMbps} style={styles.miniArtist} />
              </View>
              <Pressable
                onPress={(event) => { event.stopPropagation(); togglePlay(); }}
                style={styles.miniPlayButton}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={status?.playing ? "Pausar música" : "Reproduzir música"}
              >
                <MaterialIcons name={status?.playing ? "pause" : "play-arrow"} size={25} color="#fff" />
              </Pressable>
            </Pressable>
          </Animated.View>
        )}
      </View>
      <Modal visible={isExpanded} animationType="slide" onRequestClose={() => setIsExpanded(false)}>
        <View style={[styles.playerScreen, isLandscape && styles.playerScreenLandscape, { paddingTop: 0, paddingLeft: isLandscape ? Math.max(72, insets.left + 22) : undefined, paddingRight: isLandscape ? Math.max(72, insets.right + 22) : undefined }]}><DynamicWallpaper imageUrl={selectedWallpaper?.imageUrl} /><View style={[styles.playerColumn, isLandscape && styles.playerColumnLandscape]}><View style={[styles.playerTopBar, isLandscape && styles.playerTopBarLandscape]}><Pressable onPress={() => setIsExpanded(false)} style={[styles.closeButton, isLandscape && styles.closeButtonLandscape]} hitSlop={15} accessibilityLabel="Fechar player"><MaterialIcons name="keyboard-arrow-down" size={30} color="#fff" /></Pressable></View>
          {activeTrack && <>
            <Animated.View style={[styles.cover, isLandscape && styles.coverLandscape, { marginTop: playerTopInset }, isLandscape && { width: landscapeCoverSize, height: landscapeCoverSize, borderRadius: landscapeCoverSize / 2 }, { transform: [{ rotate: spin }] }]}><Image source={activeCover} style={styles.coverImage} resizeMode="cover" /></Animated.View>
            <View style={[styles.playerMetaRow, isLandscape && styles.playerMetaRowLandscape]}><View style={styles.playerMeta}><Text numberOfLines={1} style={styles.playerTitle}>{activeTrack.title}</Text><ArtistLabel artist={activeTrack.artist} bitrateMbps={activeTrack.bitrateMbps} style={styles.playerArtist} /></View><Pressable onPress={() => Linking.openURL(INSTAGRAM_URL)} hitSlop={12} accessibilityLabel="Instagram @onexxe" style={styles.instagramButton}><MaterialCommunityIcons name="instagram" size={31} color="#fff" /></Pressable></View>
            <View style={[styles.progressArea, isLandscape && styles.progressAreaLandscape]} {...seekResponder.panHandlers}><View onLayout={(event) => { progressWidth.current = Math.max(1, event.nativeEvent.layout.width); }} style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progressPercent}%`, backgroundColor: wallpaperTheme.accentText }]} />
<View pointerEvents="none" style={[styles.progressThumb, seekActive && styles.progressThumbActive, { left: `${progressPercent}%`, backgroundColor: wallpaperTheme.accentText }]} />
</View><View style={styles.timeRow}><Text style={styles.timeText}>{formatTime(displayedCurrentTime)}</Text><Text style={styles.timeText}>{formatTime(progressDuration)}</Text></View></View>
            <View style={[styles.controls, isLandscape && styles.controlsLandscape]}>
              <Pressable
                onPress={toggleShuffle}
                accessibilityLabel={shuffleEnabled ? "Desativar modo aleatório" : "Ativar modo aleatório"}
                style={[styles.modeButton, isLandscape && styles.modeButtonLandscape, shuffleEnabled && styles.modeButtonActive, shuffleEnabled && { backgroundColor: wallpaperTheme.accentSurface }]}
              >
                <ShuffleModeIcon color={shuffleIconColor} />
              </Pressable>
              <Pressable onPress={() => skip(-1)} style={[styles.skipButton, isLandscape && styles.skipButtonLandscape]} accessibilityLabel="Faixa anterior">
                <MaterialIcons name="skip-previous" size={isLandscape ? 28 : 32} color="#fff" />
              </Pressable>
              <Pressable onPress={togglePlay} style={[styles.playButton, isLandscape && styles.playButtonLandscape]} accessibilityLabel={status?.playing ? "Pausar" : "Reproduzir"}>
                <MaterialIcons name={status?.playing ? "pause" : "play-arrow"} size={isLandscape ? 34 : 38} color="#000" />
              </Pressable>
              <Pressable onPress={() => skip(1)} style={[styles.skipButton, isLandscape && styles.skipButtonLandscape]} accessibilityLabel="Próxima faixa">
                <MaterialIcons name="skip-next" size={isLandscape ? 28 : 32} color="#fff" />
              </Pressable>
              <Pressable
                onPress={cycleRepeatMode}
                accessibilityLabel={playMode === "repeat" ? "Repetir música" : playMode === "auto" ? "Reproduzir próxima automaticamente" : "Ativar reprodução automática"}
                style={[styles.modeButton, isLandscape && styles.modeButtonLandscape, styles.repeatButton, isLandscape && styles.repeatButtonLandscape, playMode !== "off" && styles.modeButtonActive, playMode !== "off" && { backgroundColor: wallpaperTheme.accentSurface }]}
              >
                <RepeatModeIcon once={playMode === "repeat"} color={repeatIconColor} />
              </Pressable>
            </View>
            {!isLandscape && <FlatList data={visibleTracks} keyExtractor={(item) => item.id} style={styles.portraitQueue} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false} renderItem={({ item }) => (
              <SwipeToDeleteRow onPress={() => playTrack(item)} onMore={() => setActionTrack(item)}>
                <View style={styles.trackThumb}>{item.coverUri ? <Image source={{ uri: item.coverUri }} style={styles.trackThumbImage} resizeMode="cover" /> : <MaterialIcons name={activeTrack?.id === item.id && status?.playing ? "equalizer" : "play-arrow"} size={19} color="#fff" />}</View>
                <View style={styles.trackInfo}><Text numberOfLines={1} style={styles.trackTitle}>{item.title}</Text><ArtistLabel artist={item.artist} bitrateMbps={item.bitrateMbps} style={styles.trackArtist} /></View><BassIndicator active={activeTrack?.id === item.id && !!status?.playing} color={wallpaperTheme.accentText} />
              </SwipeToDeleteRow>
            )} />}
            {false && !isLandscape && <View style={styles.trackInfoPanel}>
              <Text style={styles.infoEyebrow}>VÍDEO DA MÚSICA</Text>
              {localVideo ? (
                <Pressable onPress={() => { videoManualPlayback.current = true; audioPlayer.pause(); localVideoPlayer.play(); }} style={styles.youtubeFrame} accessibilityLabel="Reproduzir vídeo da música">
                  <VideoView player={localVideoPlayer} style={styles.localVideo} nativeControls={false} contentFit="contain" allowsFullscreen={false} useExoShutter={false} />
                </Pressable>
              ) : (
                <Text style={styles.youtubeUnavailable}>Vídeo não encontrado no dispositivo.</Text>
              )}
            </View>}
          </>}
          </View>
          {isLandscape && <View style={styles.landscapeRail}>
            {false ? (
              <View style={styles.landscapeInfoPanel}>
                <Text style={styles.infoEyebrow}>VÍDEO DA MÚSICA</Text>
                {localVideo ? (
                  <Pressable onPress={() => { videoManualPlayback.current = true; audioPlayer.pause(); localVideoPlayer.play(); }} style={styles.youtubeFrame} accessibilityLabel="Reproduzir vídeo da música">
                    <VideoView player={localVideoPlayer} style={styles.localVideo} nativeControls={false} contentFit="contain" allowsFullscreen={false} useExoShutter={false} />
                  </Pressable>
                ) : <Text style={styles.youtubeUnavailable}>Vídeo não encontrado no dispositivo.</Text>}
              </View>
            ) : (
              <FlatList data={visibleTracks} keyExtractor={(item) => item.id} contentContainerStyle={styles.list} renderItem={({ item }) => (
                <SwipeToDeleteRow onPress={() => playTrack(item)} onMore={() => setActionTrack(item)}>
                  <View style={styles.trackThumb}>{item.coverUri ? <Image source={{ uri: item.coverUri }} style={styles.trackThumbImage} resizeMode="cover" /> : <MaterialIcons name={activeTrack?.id === item.id && status?.playing ? "equalizer" : "play-arrow"} size={19} color="#fff" />}</View>
                  <View style={styles.trackInfo}><Text numberOfLines={1} style={styles.trackTitle}>{item.title}</Text><ArtistLabel artist={item.artist} bitrateMbps={item.bitrateMbps} style={styles.trackArtist} /></View><BassIndicator active={activeTrack?.id === item.id && !!status?.playing} color={wallpaperTheme.accentText} />
                </SwipeToDeleteRow>
              )} />
            )}
          </View>}
        </View>
      </Modal>
      <Modal visible={actionTrack !== null} transparent animationType="slide" onRequestClose={() => setActionTrack(null)}>
        <Pressable style={styles.actionSheetOverlay} onPress={() => setActionTrack(null)}>
          <Pressable style={[styles.trackActionSheet, { paddingBottom: Math.max(insets.bottom + 18, 32), backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }]} onPress={(event) => event.stopPropagation()}>
            <View style={[styles.actionSheetHandle, { backgroundColor: wallpaperTheme.accentText }]} />
            {actionTrack && (
              <View style={styles.actionSheetTrack}>
                <View style={[styles.actionSheetCover, { backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }]}>
                  {actionTrack.coverUri ? <Image source={{ uri: actionTrack.coverUri }} style={styles.actionSheetCoverImage} resizeMode="cover" /> : <Logo size={28} />}
                </View>
                <View style={styles.actionSheetTrackInfo}>
                  <Text numberOfLines={1} style={styles.actionSheetTitle}>{actionTrack.title}</Text>
                  <ArtistLabel artist={actionTrack.artist} bitrateMbps={actionTrack.bitrateMbps} style={[styles.actionSheetArtist, { color: wallpaperTheme.accentText }]} />
                </View>
                <Pressable
                  onPress={() => shareTrack(actionTrack)}
                  style={({ pressed }) => [styles.actionSheetShare, pressed && { opacity: 0.72 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Compartilhar faixa"
                >
                  <ShareExternalIcon color={wallpaperTheme.accentText} />
                </Pressable>
              </View>
            )}
            <View style={styles.actionSheetActions}>
              <Pressable
                onPress={() => actionTrack && removeTrackFromLibrary(actionTrack)}
                style={({ pressed }) => [styles.actionSheetAction, { backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }, pressed && { opacity: 0.72 }]}
                accessibilityRole="button"
                accessibilityLabel="Excluir faixa"
              >
                <MaterialIcons name="delete-outline" size={24} color={wallpaperTheme.accentText} />
                <Text style={[styles.actionSheetDeleteText, { color: wallpaperTheme.accentText }]}>Excluir</Text>
              </Pressable>
              <Pressable
                onPress={() => setSpeedOptionsOpen((open) => !open)}
                style={({ pressed }) => [styles.actionSheetAction, speedOptionsOpen && { backgroundColor: wallpaperTheme.accent }, { borderColor: wallpaperTheme.accentBorder }, pressed && { opacity: 0.72 }]}
                accessibilityRole="button"
                accessibilityLabel="Alterar velocidade de reprodução"
                accessibilityState={{ expanded: speedOptionsOpen }}
              >
                <Text style={[styles.actionSheetDeleteText, { color: wallpaperTheme.accentText }]}>{formatPlaybackSpeed(playbackSpeed)}</Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => setInfoExpanded((expanded) => !expanded)}
              style={({ pressed }) => [styles.actionSheetInfoButton, { backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }, infoExpanded && { backgroundColor: wallpaperTheme.accent }, pressed && { opacity: 0.72 }]}
              accessibilityRole="button"
              accessibilityLabel="Ver informações da faixa"
              accessibilityState={{ expanded: infoExpanded }}
            >
              <MaterialIcons name={infoExpanded ? "expand-less" : "info-outline"} size={22} color={wallpaperTheme.accentText} />
              <Text style={[styles.actionSheetDeleteText, { color: wallpaperTheme.accentText }]}>Informações</Text>
            </Pressable>
            {infoExpanded && actionTrack && (
              <View style={[styles.metadataPanel, { borderColor: wallpaperTheme.accentBorder, backgroundColor: wallpaperTheme.accentSurface }]}> 
                <MetadataRow label="Título" value={actionTrack.title} />
                <MetadataRow label="Artista" value={actionTrack.artist} />
                <MetadataRow label="Álbum" value={actionTrack.album || "Não informado"} />
                <MetadataRow label="Duração" value={actionTrack.duration ? formatTime(actionTrack.duration) : "Não informado"} />
                <MetadataRow label="Bitrate" value={formatBitrateK(actionTrack.bitrateMbps) || "Não informado"} />
                <MetadataRow label="Origem" value="Armazenamento local" />
              </View>
            )}
            {speedOptionsOpen && (
              <View style={[styles.speedOptions, { borderColor: wallpaperTheme.accentBorder, backgroundColor: wallpaperTheme.accentSurface }]}>
                <SpeedSlider
                  value={playbackSpeed}
                  onChange={applyPlaybackSpeed}
                  accentBorder={wallpaperTheme.accentBorder}
                />
              </View>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000", overflow: "hidden" }, wallpaperContainer: { ...StyleSheet.absoluteFillObject, overflow: "hidden" }, wallpaperBase: { ...StyleSheet.absoluteFillObject, backgroundColor: "#03030a" }, wallpaperLights: { ...StyleSheet.absoluteFillObject, opacity: WALLPAPER_OPACITY }, wallpaperShade: { ...StyleSheet.absoluteFillObject, backgroundColor: WALLPAPER_SHADE_COLOR }, deviceStatusBanner: { position: "absolute", top: 68, right: 18, zIndex: 20, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 16, backgroundColor: "#202020", borderWidth: 1, borderColor: "#383838" }, deviceStatusText: { color: "#fff", fontSize: 12, fontWeight: "700" }, swipeRowContainer: { position: "relative", overflow: "hidden" }, swipeRow: { flexDirection: "row", alignItems: "center", minWidth: 0 }, trackRowMain: { flex: 1, minWidth: 0 }, moreButton: { width: 48, minHeight: 76, alignItems: "center", justifyContent: "center" }, deleteButton: { minHeight: 44, marginRight: 14, paddingHorizontal: 12, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: "#7d2525" }, deleteButtonText: { color: "#fff", fontSize: 13, fontWeight: "700" }, deleteReveal: { position: "absolute", left: 0, top: 0, bottom: 0, width: 150, alignItems: "flex-end", justifyContent: "center", paddingRight: 22, backgroundColor: "#3a1717" }, header: { width: "100%", minWidth: 0, height: 76, paddingHorizontal: 22, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },   headerActions: { flexDirection: "row", alignItems: "center", gap: 8 }, searchButton: { width: 42, height: 42, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#151515" }, settingsButton: { width: 42, height: 42, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#151515" }, searchBox: { flexGrow: 0, flexShrink: 0, width: 190, maxWidth: 190, height: 42, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, backgroundColor: "#151515", flexDirection: "row", alignItems: "center", gap: 7, overflow: "hidden" }, settingsPanel: { marginTop: 10, marginBottom: 4, borderRadius: 14, backgroundColor: "#111", borderWidth: 1, borderColor: "#222", overflow: "hidden" }, settingsRow: { minHeight: 48, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, settingsRowLabel: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }, settingsText: { color: "#ddd", fontSize: 14 }, wallpaperOptions: { paddingHorizontal: 8, paddingBottom: 8 }, wallpaperOption: { minHeight: 48, paddingHorizontal: 8, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 10 }, wallpaperOptionActive: { backgroundColor: "#1d1d1d" }, wallpaperPreview: { width: 30, height: 30, borderRadius: 8, borderWidth: 1, borderColor: "#333" }, wallpaperPreviewAmbient: { backgroundColor: "#251919" }, wallpaperPreviewBlack: { backgroundColor: "#000" }, searchInput: { flex: 1, minWidth: 0, height: 42, color: "#fff", backgroundColor: "transparent", borderWidth: 0, paddingHorizontal: 0, paddingVertical: 0, fontSize: 15, lineHeight: 21, textAlign: "left", textAlignVertical: "center", includeFontPadding: false }, brand: { flexDirection: "row", alignItems: "center", gap: 10 }, brandName: { color: "#fff", fontSize: 22, fontWeight: "700", letterSpacing: -0.5 },   tabHeading: { flexDirection: "row", gap: 24, paddingHorizontal: 22, paddingBottom: 16 }, heading: { color: "#555", fontSize: 16, fontWeight: "700" }, headingActive: { color: "#fff" }, list: { paddingBottom: 24 }, homeListWithMini: { paddingBottom: 100 }, loader: { marginTop: 80 }, trackRow: { minHeight: 76, paddingHorizontal: 22, paddingVertical: 12, flexDirection: "row", alignItems: "center", borderBottomColor: "#101010", borderBottomWidth: 1, gap: 15 }, trackThumb: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#151515", alignItems: "center", justifyContent: "center", overflow: "hidden" }, trackThumbImage: { width: "100%", height: "100%" }, trackInfo: { flex: 1, minWidth: 0 }, artistLabel: { minWidth: 0, flexShrink: 1, flexDirection: "row", alignItems: "center" }, artistText: { flex: 1, minWidth: 0 }, artistBitrate: { marginLeft: 8, fontSize: 11, fontWeight: "700", letterSpacing: 0.2 }, trackTitle: { color: "#f5f5f5", fontSize: 15, fontWeight: "700" }, trackArtist: { color: "#777", fontSize: 13, marginTop: 4 }, empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 24 }, emptyText: { color: "#777", marginTop: 18, fontSize: 14 }, bottomBar: { position: "absolute", bottom: 0, left: 0, right: 0, height: 82, paddingBottom: 12, backgroundColor: "#000", borderTopColor: "#111", borderTopWidth: 1, flexDirection: "row", justifyContent: "space-around", alignItems: "center" }, bottomItem: { alignItems: "center", gap: 3, minWidth: 110 }, bottomText: { color: "#666", fontSize: 12 }, bottomTextActive: { color: "#fff" }, miniPlayer: { position: "absolute", left: 16, right: 16, height: 64, paddingHorizontal: 10, backgroundColor: "rgba(20,20,20,0.94)", flexDirection: "row", alignItems: "center", borderRadius: 12, overflow: "hidden" }, miniPlayerContent: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" }, miniCover: { width: 42, height: 42, borderRadius: 21, overflow: "hidden", backgroundColor: "#202020", marginLeft: 2 }, miniCoverImage: { width: "100%", height: "100%" }, miniInfo: { flex: 1, minWidth: 0, marginLeft: 12, marginRight: 10 }, miniTitle: { color: "#fff", fontSize: 14, fontWeight: "700" }, miniArtist: { color: "#777", fontSize: 12, marginTop: 4 }, miniPlayButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" }, miniControls: { display: "none" },   playerScreen: { flex: 1, backgroundColor: "#000", paddingTop: 0, paddingHorizontal: 20, overflow: "hidden" }, playerScreenLandscape: { flexDirection: "row", gap: 24, paddingTop: 0, paddingBottom: 8, paddingHorizontal: 0 }, playerColumn: { flex: 1, minWidth: 0 }, playerColumnLandscape: { maxWidth: 560, justifyContent: "flex-start", minHeight: 0 }, landscapeRail: { flex: 1, minWidth: 0, borderLeftWidth: 1, borderLeftColor: "#171717", paddingLeft: 22, paddingTop: 8, paddingBottom: 0 }, landscapeInfoPanel: { flex: 1, justifyContent: "center" }, landscapeTrackRow: { paddingHorizontal: 8 }, playerTopBar: { height: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, playerTopBarLandscape: { height: 36 }, closeButton: { height: 40, width: 40, alignItems: "flex-start", justifyContent: "center" }, closeButtonLandscape: { transform: [{ translateY: 0 }] }, infoButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "#111", borderWidth: 1, borderColor: "#2c2c2c" }, infoButtonActive: { backgroundColor: "#242424", borderColor: "#555" }, cover: { alignSelf: "center", width: 290, height: 290, borderRadius: 145, backgroundColor: "#151515", marginTop: 10, overflow: "hidden", shadowColor: "#fff", shadowOpacity: 0.08, shadowRadius: 30, shadowOffset: { width: 0, height: 0 } }, coverImage: { width: "100%", height: "100%" }, coverLandscape: { width: 220, height: 220, borderRadius: 110, marginTop: 0 }, playerMetaRow: { marginTop: 24, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }, playerMeta: { flex: 1 }, playerMetaRowLandscape: { marginTop: 10, gap: 10 }, playerTitle: { color: "#fff", fontSize: 22, fontWeight: "800" }, playerArtist: { color: "#777", fontSize: 15, marginTop: 8 }, instagramButton: { width: 42, height: 42, alignItems: "center", justifyContent: "center" }, progressArea: { marginTop: 18 }, progressAreaLandscape: { marginTop: 10 }, progressTrack: { height: 4, borderRadius: 2, backgroundColor: "#383838", overflow: "visible" }, progressFill: { height: 4, borderRadius: 2, backgroundColor: "#fff" }, progressThumb: { position: "absolute", top: -3, marginLeft: -5, width: 10, height: 10, borderRadius: 5, backgroundColor: "#fff" }, progressThumbActive: { transform: [{ scale: 1.35 }] }, timeRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 }, timeText: { color: "#777", fontSize: 11 }, trackInfoPanel: { marginTop: 24, paddingTop: 16, paddingBottom: 4, borderTopWidth: 1, borderTopColor: "#171717" }, infoEyebrow: { color: "#666", fontSize: 10, letterSpacing: 1.2, fontWeight: "700" }, infoTitle: { color: "#fff", fontSize: 17, fontWeight: "700", marginTop: 8 }, infoArtist: { color: "#888", fontSize: 14, marginTop: 5 }, infoMetaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 14 }, infoMetaLabel: { color: "#666", fontSize: 12 },   infoMetaValue: { color: "#aaa", fontSize: 12 }, youtubeLoader: { marginTop: 18 },   youtubeFrame: { width: "100%", aspectRatio: 16 / 9, marginTop: 14, borderRadius: 14, overflow: "hidden", backgroundColor: "#171717" }, localVideo: { width: "100%", height: "100%", backgroundColor: "#171717" }, youtubeWebView: { flex: 1, backgroundColor: "#171717" }, youtubeLink: { alignSelf: "flex-start", marginTop: 14, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: "#555" }, youtubeLinkText: { color: "#fff", fontSize: 13, fontWeight: "700" }, youtubeUnavailable: { color: "#666", fontSize: 12, marginTop: 16 }, controlsLandscape: { marginTop: "auto", paddingHorizontal: 6, paddingBottom: 0 }, portraitQueue: { flex: 1, minHeight: 0, marginTop: 12 }, controls: {
 marginTop: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, playButton: { width: 72, height: 72, borderRadius: 36, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }, playButtonLandscape: { width: 64, height: 64, borderRadius: 32 }, skipButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" }, skipButtonLandscape: { width: 36, height: 36 }, modeButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" }, modeButtonLandscape: { width: 40, height: 40, borderRadius: 20 }, modeButtonActive: { backgroundColor: "transparent" }, repeatButton: { width: 44, height: 44, borderRadius: 22 }, repeatButtonLandscape: { width: 40, height: 40, borderRadius: 20 }, repeatIcon: { width: 30, height: 30, alignItems: "center", justifyContent: "center" }, repeatOneBadge: { position: "absolute", right: 2, bottom: 1, fontSize: 10, lineHeight: 11, fontWeight: "800" },   queue: { marginTop: 18 }, actionSheetOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "transparent" },   actionSheetActions: { flexDirection: "row", gap: 10 }, actionSheetInfoButton: { minHeight: 52, marginTop: 10, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }, metadataPanel: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1, gap: 2 }, metadataRow: { minHeight: 32, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }, metadataLabel: { flexShrink: 0, color: "rgba(255,255,255,0.48)", fontSize: 12 }, metadataValue: { flex: 1, color: "rgba(255,255,255,0.86)", fontSize: 12, textAlign: "right" }, actionSheetAction: { flex: 1, minHeight: 52, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#151515" }, speedOptions: { marginTop: 10, padding: 0, borderRadius: 22, borderWidth: 0, overflow: "visible" }, speedSliderContainer: { gap: 0, paddingHorizontal: 0 }, speedSliderLabels: { display: "none" }, speedSliderLabel: { fontSize: 12, fontWeight: "700" }, speedSliderValue: { fontSize: 16, fontWeight: "800" }, speedSliderTrack: { height: 58, borderRadius: 22, position: "relative", justifyContent: "center", overflow: "visible" }, speedSliderFill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 22, zIndex: 1 }, trackActionSheet: { width: "100%", paddingTop: 10, paddingHorizontal: 20, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: "#151515", borderTopWidth: 1, borderColor: "#2a2a2a" }, actionSheetHandle: { alignSelf: "center", width: 42, height: 4, borderRadius: 2, marginBottom: 20, backgroundColor: "#666" }, actionSheetTrack: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 20 }, actionSheetCover: { width: 48, height: 48, borderRadius: 12, borderWidth: 1, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#252525" }, actionSheetCoverImage: { width: "100%", height: "100%" }, actionSheetTrackInfo: { flex: 1, minWidth: 0 }, actionSheetTitle: { color: "#fff", fontSize: 16, fontWeight: "700" }, actionSheetArtist: { color: "#888", fontSize: 13, marginTop: 5 }, actionSheetShare: { width: 44, height: 44, borderRadius: 22, borderWidth: 0, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" }, actionSheetDelete: { minHeight: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#151515" }, actionSheetDeleteText: { color: "#fff", fontSize: 15, fontWeight: "700" },
queueRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomColor: "#111", borderBottomWidth: 1 }, queueThumb: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#151515", alignItems: "center", justifyContent: "center", overflow: "hidden" }, queueThumbImage: { width: "100%", height: "100%" },
});
