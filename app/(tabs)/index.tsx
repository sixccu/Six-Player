import { MaterialIcons } from "@expo/vector-icons";
import * as MediaLibrary from "expo-media-library";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import * as FileSystem from "expo-file-system/legacy";
import { Asset } from "expo-asset";
import { setAudioModeAsync, setIsAudioActiveAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Alert,
  AppState,
  Easing,
  RefreshControl,
  Image,
  Modal,
  Platform,
  Pressable,
  PanResponder,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  NativeModules,
  DeviceEventEmitter,
  useWindowDimensions,
} from "react-native";
import ReanimatedAnimated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { ScreenContainer } from "@/components/screen-container";
import { AmbientLights } from "@/components/ambient-lights";
import { SpicyDynamicBackground } from "@/components/spicy-dynamic-background";
import { PlayerLyrics } from "@/components/player-lyrics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path, Rect } from "react-native-svg";
import { getWallpaperTheme } from "@/lib/wallpaper-theme";
import { getCoverSwipeAction, isHorizontalCoverSwipe, isVerticalCoverSwipe } from "@/lib/cover-swipe-action";
import { formatPlaybackSpeed, normalizePlaybackSpeed, playbackSpeedFromOffset, playbackSpeedProgress } from "@/lib/playback-speed";
import { applyPlaybackRateWithPitchShift } from "@/lib/playback-rate";
import { loadLyricsForTrack, type LyricsResult } from "@/lib/lyrics";
import { ensureNativePlaybackStarted } from "@/lib/audio-autoplay";
import { waitForReplacedSource } from "@/lib/player-transition";


const USER_LOGO = require("../../assets/images/icon.png");
const APP_LOGO_ASSET = Asset.fromModule(USER_LOGO);
const APP_LOGO_URI = APP_LOGO_ASSET.localUri ?? APP_LOGO_ASSET.uri;

type Track = {
  id: string;
  title: string;
  artist: string;
  album?: string;
  uri?: string;
  duration?: number;
  coverUri?: string;
  dominantColor?: string;
  coverColors?: string[];
  assetId?: string;
  bitrateMbps?: number;
};

type TrackFolder = {
  id: string;
  title: string;
  subtitle: string;
  tracks: Track[];
  icon: keyof typeof MaterialIcons.glyphMap;
};

type PlaybackMode = "off" | "auto" | "repeat";

type PlaybackResume = {
  trackId: string;
  position: number;
  speed: number;
};

type PlayTrackOptions = {
  openPlayer?: boolean;
  autoPlay?: boolean;
  resumePosition?: boolean;
};

function normalizeArtistKey(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim() || "artista desconhecido";
}

function formatTime(value = 0) {
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function parseStoredJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function parseStoredStringArray(value: string | null): string[] {
  const parsed = parseStoredJson<unknown>(value, []);
  return Array.isArray(parsed) && parsed.every((item) => typeof item === "string") ? parsed : [];
}

function parseStoredRecord<T extends Record<string, unknown>>(value: string | null): T {
  const parsed = parseStoredJson<unknown>(value, {});
  return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as T : {} as T;
}

function debugMediaControl(message: string) {
  if (__DEV__) console.debug(`[MediaControl] ${message}`);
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
        accessibilityValue={{ min: 0.65, max: 1.5, now: normalizePlaybackSpeed(value) }}
      >
        <View style={[styles.speedSliderFill, { right: Math.max(0, width * (1 - progress)), backgroundColor: "rgba(255,255,255,0.3)" }]} />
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

// Native extraction is preferred. The JS fallback can otherwise create several
// full-size copies of a large audio file in memory while converting to Base64.
const MAX_JS_AUDIO_FALLBACK_BYTES = 32 * 1024 * 1024;

async function canUseJsAudioFallback(uri: string) {
  try {
    const info = await FileSystem.getInfoAsync(uri) as FileSystem.FileInfo & { size?: number };
    return info.exists && (info.size === undefined || info.size <= MAX_JS_AUDIO_FALLBACK_BYTES);
  } catch {
    return false;
  }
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
  if (Platform.OS === "android") {
    const nativeReader = NativeModules.OneAudioMetadata as {
      getMetadata?: (sourceUri: string) => Promise<EmbeddedAudioMetadata>;
    } | undefined;
    if (nativeReader?.getMetadata) {
      try {
        // Native extraction writes a cached artwork file without copying the
        // complete audio into the JS heap. Do not fall back to Base64 on Android
        // when the native module is present.
        return (await nativeReader.getMetadata(uri))?.coverUri;
      } catch {
        return undefined;
      }
    }
  }
  try {
    if (!(await canUseJsAudioFallback(uri))) return undefined;
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    const bytes = base64ToBytes(base64);
    const tagStart = findBytes(bytes, [0x49, 0x44, 0x33], 0);
    if (tagStart < 0 || bytes.length < tagStart + 10) return undefined;
    const version = bytes[tagStart + 3];
    if (version < 2 || version > 4) return undefined;
    const frameHeaderSize = version === 2 ? 6 : 10;
    let offset = tagStart + 10;
    const tagSize = version === 2
      ? (bytes[tagStart + 6] << 16) | (bytes[tagStart + 7] << 8) | bytes[tagStart + 8]
      : version === 4
        ? ((bytes[tagStart + 6] & 0x7f) << 21) | ((bytes[tagStart + 7] & 0x7f) << 14) | ((bytes[tagStart + 8] & 0x7f) << 7) | (bytes[tagStart + 9] & 0x7f)
        : ((bytes[tagStart + 6] & 0x7f) << 21) | ((bytes[tagStart + 7] & 0x7f) << 14) | ((bytes[tagStart + 8] & 0x7f) << 7) | (bytes[tagStart + 9] & 0x7f);
    const tagEnd = Math.min(bytes.length, tagStart + 10 + tagSize);
    while (offset + frameHeaderSize < tagEnd) {
      const idLength = version === 2 ? 3 : 4;
      const frameId = String.fromCharCode(...bytes.slice(offset, offset + idLength));
      const frameSize = version === 2
        ? (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5]
        : version === 4
          ? ((bytes[offset + 4] & 0x7f) << 21) | ((bytes[offset + 5] & 0x7f) << 14) | ((bytes[offset + 6] & 0x7f) << 7) | (bytes[offset + 7] & 0x7f)
          : (bytes[offset + 4] << 24) | (bytes[offset + 5] << 16) | (bytes[offset + 6] << 8) | bytes[offset + 7];
      if (!frameId.trim() || frameSize <= 0) break;
      const frameStart = offset + frameHeaderSize;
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
  coverColors?: string[];
  bitrate?: string | number;
};

function bitrateToMbps(value?: string | number) {
  const bitsPerSecond = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(bitsPerSecond) || bitsPerSecond <= 0) return undefined;
  const normalizedBitsPerSecond = bitsPerSecond < 10_000 ? bitsPerSecond * 1_000 : bitsPerSecond;
  return Math.round((normalizedBitsPerSecond / 1_000_000) * 1000) / 1000;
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
        // A native result is authoritative even when the file has no embedded
        // fields. This prevents the Android fallback from reading the whole
        // audio file into a Base64 string.
        return nativeMetadata;
      }
    } catch {
      // Expo Go e builds antigas podem não conter o módulo nativo.
    }
  }
  try {
    if (!(await canUseJsAudioFallback(uri))) return nativeMetadata;
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    const bytes = base64ToBytes(base64);
    const tagStart = findBytes(bytes, [0x49, 0x44, 0x33], 0);
    if (tagStart < 0 || bytes.length < tagStart + 10) return undefined;
    const version = bytes[tagStart + 3];
    if (version < 2 || version > 4) return undefined;
    const frameHeaderSize = version === 2 ? 6 : 10;
    const tagSize = version === 2
      ? (bytes[tagStart + 6] << 16) | (bytes[tagStart + 7] << 8) | bytes[tagStart + 8]
      : ((bytes[tagStart + 6] & 0x7f) << 21) | ((bytes[tagStart + 7] & 0x7f) << 14) | ((bytes[tagStart + 8] & 0x7f) << 7) | (bytes[tagStart + 9] & 0x7f);
    const tagEnd = Math.min(bytes.length, tagStart + 10 + tagSize);
    let artist = "";
    let title = "";
    let album = "";
    let offset = tagStart + 10;
    while (offset + frameHeaderSize <= tagEnd) {
      const idLength = version === 2 ? 3 : 4;
      const frameId = String.fromCharCode(...bytes.slice(offset, offset + idLength));
      const frameSize = version === 2
        ? (bytes[offset + 3] << 16) | (bytes[offset + 4] << 8) | bytes[offset + 5]
        : version === 4
          ? ((bytes[offset + 4] & 0x7f) << 21) | ((bytes[offset + 5] & 0x7f) << 14) | ((bytes[offset + 6] & 0x7f) << 7) | (bytes[offset + 7] & 0x7f)
          : (bytes[offset + 4] << 24) | (bytes[offset + 5] << 16) | (bytes[offset + 6] << 8) | bytes[offset + 7];
      if (!frameId.trim() || frameSize <= 0) break;
      const frameStart = offset + frameHeaderSize;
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

function TrackFolderCard({ folder, accent, onPress, onLongPress }: { folder: TrackFolder; accent: string; onPress: () => void; onLongPress?: () => void }) {
  const firstTrack = folder.tracks[0];
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={500} style={({ pressed }) => [styles.folderCard, { borderColor: `${accent}66` }, pressed && { opacity: 0.72, transform: [{ scale: 0.97 }] }]} accessibilityRole="button" accessibilityLabel={`Abrir pasta ${folder.title}`}>
      <View style={[styles.folderCover, { backgroundColor: `${accent}40` }]}>
        {firstTrack?.coverUri ? <Image source={{ uri: firstTrack.coverUri }} style={styles.folderCoverImage} resizeMode="cover" /> : <MaterialIcons name={folder.icon} size={34} color="#fff" />}
        <View style={styles.folderBadge}><MaterialIcons name={folder.icon} size={14} color="#fff" /></View>
      </View>
      <Text numberOfLines={1} style={styles.folderTitle}>{folder.title}</Text>
      <Text numberOfLines={1} style={styles.folderSubtitle}>{folder.subtitle}</Text>
    </Pressable>
  );
}

function PlayPauseGlyph({ playing }: { playing: boolean }) {
  return <Svg width={44} height={44} viewBox="0 0 54 54" accessibilityElementsHidden>
    {playing ? <><Rect x="14" y="10" width="9" height="34" rx="2" fill="#fff" /><Rect x="31" y="10" width="9" height="34" rx="2" fill="#fff" /></> : <Path d="M18 9.5C18 7.5 20.3 6.3 22 7.4L42.8 20.9C44.9 22.3 44.9 25.7 42.8 27.1L22 40.6C20.3 41.7 18 40.5 18 38.5V9.5Z" fill="#fff" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />}
  </Svg>;
}

function TransportGlyph({ direction }: { direction: "previous" | "next" }) {
  const previous = direction === "previous";
  return <Svg width={44} height={34} viewBox="0 0 56 44" accessibilityElementsHidden>
    <Path d={previous ? "M24 5C25.8 3.7 28 5 28 7.2V36.8C28 39 25.8 40.3 24 39L4.5 24.2C2.2 22.5 2.2 21.5 4.5 19.8L24 5ZM48 5C49.8 3.7 52 5 52 7.2V36.8C52 39 49.8 40.3 48 39L28.5 24.2C26.2 22.5 26.2 21.5 28.5 19.8L48 5Z" : "M32 5C30.2 3.7 28 5 28 7.2V36.8C28 39 30.2 40.3 32 39L51.5 24.2C53.8 22.5 53.8 21.5 51.5 19.8L32 5ZM8 5C6.2 3.7 4 5 4 7.2V36.8C4 39 6.2 40.3 8 39L27.5 24.2C29.8 22.5 29.8 21.5 27.5 19.8L8 5Z"} fill="#fff" stroke="#fff" strokeWidth={1.2} strokeLinejoin="round" />
  </Svg>;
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

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<TextInput>(null);
  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const actionSheetOffset = useRef(new Animated.Value(0)).current;
  const actionSheetEntrance = useRef(new Animated.Value(1)).current;
  const searchReveal = useRef(new Animated.Value(0)).current;
  const trackSwitchProgress = useRef(new Animated.Value(1)).current;
  const playerDismissOffset = useSharedValue(0);
  const playerDismissInProgressValue = useSharedValue(0);
  const playerDismissInProgress = useRef(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [appState, setAppState] = useState(AppState.currentState);
  const isLandscape = false;
  const isCompactWidth = windowWidth < 520 || windowHeight < 760;
  const compactAvailableWidth = Math.max(160, windowWidth - insets.left - insets.right - 40);
  const playerVerticalBudget = Math.max(152, windowHeight - insets.top - insets.bottom - 330);
  const playerCoverSize = Math.floor(Math.min(compactAvailableWidth, Math.max(152, Math.min(windowHeight * 0.42, playerVerticalBudget))));
  const [playMode, setPlayMode] = useState<PlaybackMode>("off");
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
  const [favoriteTrackIds, setFavoriteTrackIds] = useState<string[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<TrackFolder | null>(null);
  const primaryControlsOpacity = useRef(new Animated.Value(1)).current;
  const miniPlayerOpacity = useRef(new Animated.Value(1)).current;
  const openFromMiniGesture = useRef(false);
  const coverScale = useRef(new Animated.Value(1)).current;
  const lyricsCoverScale = useRef(new Animated.Value(1)).current;
  const coverTranslateX = useRef(new Animated.Value(0)).current;
  const coverTranslateY = useRef(new Animated.Value(0)).current;
  const [coverLayout, setCoverLayout] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [lyricsHeaderLayout, setLyricsHeaderLayout] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [playerListHeaderLayout, setPlayerListHeaderLayout] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const lyricsReveal = useRef(new Animated.Value(0)).current;
  const [showLyrics, setShowLyrics] = useState(false);
  const [playerListMode, setPlayerListMode] = useState<"playlist" | "tracks" | null>(null);
  const playerListReveal = useRef(new Animated.Value(0)).current;
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [lyricsError, setLyricsError] = useState<string | null>(null);
  const [lyricsReloadAttempt, setLyricsReloadAttempt] = useState(0);
  const audioPlayer = useAudioPlayer(undefined, { updateInterval: 100 });
  const status = useAudioPlayerStatus(audioPlayer);
  const tracksRef = useRef<Track[]>(tracks);
  const selectedFolderRef = useRef<TrackFolder | null>(selectedFolder);
  const activeTrackColor = activeTrack?.dominantColor
    ?? tracks.find((track) => track.id === activeTrack?.id)?.dominantColor;
  const wallpaperTheme = useMemo(() => getWallpaperTheme(activeTrackColor), [activeTrackColor]);

  const finishPlayerClose = useCallback(() => {
    setIsExpanded(false);
    playerDismissOffset.value = 0;
    playerDismissInProgress.current = false;
    playerDismissInProgressValue.value = 0;
    miniPlayerOpacity.setValue(1);
    openFromMiniGesture.current = false;
  }, [miniPlayerOpacity, playerDismissInProgressValue, playerDismissOffset]);

  const openPlayer = useCallback(() => {
    cancelAnimation(playerDismissOffset);
    playerDismissInProgress.current = false;
    playerDismissInProgressValue.value = 0;
    playerDismissOffset.value = windowHeight;
    miniPlayerOpacity.stopAnimation();
    Animated.timing(miniPlayerOpacity, { toValue: 0, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    setIsExpanded(true);
  }, [miniPlayerOpacity, playerDismissOffset, playerDismissInProgressValue, windowHeight]);

  const closePlayerFromSystemBack = useCallback(() => {
    cancelAnimation(playerDismissOffset);
    finishPlayerClose();
  }, [finishPlayerClose, playerDismissOffset]);

  const playerDismissAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: playerDismissOffset.value }],
  }));

  useEffect(() => {
    setSpeedOptionsOpen(false);
    setInfoExpanded(false);
    actionSheetOffset.setValue(0);
    actionSheetEntrance.setValue(0);
    if (actionTrack) Animated.spring(actionSheetEntrance, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 5 }).start();
  }, [actionTrack, actionSheetEntrance, actionSheetOffset]);
  useEffect(() => {
    Animated.timing(searchReveal, { toValue: searchOpen ? 1 : 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [searchOpen, searchReveal]);

  useEffect(() => {
    if (!searchOpen) return;
    const frame = requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [searchOpen]);

  const coverSwipeResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, gesture) => isVerticalCoverSwipe(gesture.dx, gesture.dy) || isHorizontalCoverSwipe(gesture.dx, gesture.dy),
    onPanResponderTerminationRequest: (_, gesture) => gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderRelease: (_, gesture) => {
      const action = getCoverSwipeAction(gesture.dx, gesture.dy, gesture.vx, gesture.vy);
      if (action === "show-lyrics") setShowLyrics(true);
      else if (action === "collapse-player") {
        playerDismissInProgress.current = true;
        playerDismissOffset.value = withTiming(windowHeight, { duration: 220 }, (finished) => {
          if (finished) runOnJS(finishPlayerClose)();
        });
      } else if (action === "next-track") skipRef.current(1, false);
      else if (action === "previous-track") skipRef.current(-1, false);
      else if (Math.abs(gesture.dx) < 12 && Math.abs(gesture.dy) < 12) togglePlayRef.current();
    },
  }), [finishPlayerClose, playerDismissOffset, windowHeight]);
  const playerVerticalResponder = useMemo(() => PanResponder.create({
    // Reference architecture: the expanded player itself is the draggable surface.
    // The mini bar stays anchored; only the full-screen container follows the finger.
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (_, gesture) => gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderGrant: () => {
      cancelAnimation(playerDismissOffset);
      playerDismissInProgress.current = false;
    },
    onPanResponderMove: (_, gesture) => {
      playerDismissOffset.value = Math.max(0, Math.min(windowHeight, gesture.dy));
    },
    onPanResponderRelease: (_, gesture) => {
      const shouldCollapse = gesture.dy > windowHeight * 0.5 || gesture.vy > 0.7;
      if (shouldCollapse) {
        playerDismissInProgress.current = true;
        playerDismissInProgressValue.value = 1;
        playerDismissOffset.value = withTiming(windowHeight, { duration: 220 }, (finished) => {
          if (finished) runOnJS(finishPlayerClose)();
        });
      } else {
        playerDismissOffset.value = 0;
      }
    },
    onPanResponderTerminate: () => {
      playerDismissOffset.value = 0;
    },
  }), [finishPlayerClose, playerDismissInProgressValue, playerDismissOffset, windowHeight]);
  const miniPlayerResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (_, gesture) => gesture.dy < -6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dy < -6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderGrant: () => {
      cancelAnimation(playerDismissOffset);
      playerDismissOffset.value = windowHeight;
      miniPlayerOpacity.setValue(1);
    },
    onPanResponderMove: (_, gesture) => {
      const openProgress = Math.max(0, Math.min(1, -gesture.dy / Math.max(1, windowHeight * 0.72)));
      playerDismissOffset.value = Math.max(0, Math.min(windowHeight, windowHeight + gesture.dy));
      miniPlayerOpacity.setValue(Math.max(0, 1 - openProgress * 1.6));
    },
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy < -56 || gesture.vy < -0.45) {
        openFromMiniGesture.current = true;
        playerDismissInProgress.current = false;
        playerDismissInProgressValue.value = 0;
        setIsExpanded(true);
      } else {
        playerDismissOffset.value = windowHeight;
        miniPlayerOpacity.setValue(1);
      }
    },
    onPanResponderTerminate: () => {
      playerDismissOffset.value = windowHeight;
      miniPlayerOpacity.setValue(1);
    },
  }), [miniPlayerOpacity, playerDismissInProgressValue, playerDismissOffset, windowHeight]);
  const actionSheetResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderMove: (_, gesture) => {
      if (gesture.dy > 0) actionSheetOffset.setValue(gesture.dy);
    },
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy > 110 || gesture.vy > 1.2) {
        Animated.timing(actionSheetOffset, { toValue: 520, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
          if (finished) setActionTrack(null);
        });
      } else {
        Animated.spring(actionSheetOffset, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
      }
    },
    onPanResponderTerminate: () => {
      Animated.spring(actionSheetOffset, { toValue: 0, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
    },
  }), [actionSheetOffset]);

  const togglePlayRef = useRef<() => void>(() => undefined);
  const endHandled = useRef(false);
  const coverScanId = useRef(0);
  const lyricsRequestId = useRef(0);
  const libraryRefreshId = useRef(0);
  const libraryRefreshInFlight = useRef(false);
  const screenMountedRef = useRef(true);
  const playOperationId = useRef(0);
  const ignoreCoverTapUntilRef = useRef(0);
  const sourceTransitionQueueRef = useRef<Promise<void>>(Promise.resolve());
  const statusRef = useRef(status);
  const activeTrackRef = useRef(activeTrack);
  const requestedTrackRef = useRef<Track | null>(activeTrack);
  const playbackSpeedRef = useRef(playbackSpeed);
  const hiddenTrackIdsRef = useRef(hiddenTrackIds);
  const preloadCoversRef = useRef<(items: Track[]) => void>(() => undefined);
  const playTrackRef = useRef<(track: Track, options?: PlayTrackOptions) => void>(() => undefined);
  const playbackResumeRef = useRef<PlaybackResume | null>(null);
  const restoredPlaybackRef = useRef(false);
  const audioRouteConnectedRef = useRef(false);
  statusRef.current = status;
  activeTrackRef.current = activeTrack;
  tracksRef.current = tracks;
  selectedFolderRef.current = selectedFolder;
  playbackSpeedRef.current = playbackSpeed;
  hiddenTrackIdsRef.current = hiddenTrackIds;

  useEffect(() => {
    screenMountedRef.current = true;
    return () => {
      screenMountedRef.current = false;
      coverScanId.current += 1;
      libraryRefreshId.current += 1;
      if (seekPreviewFrameRef.current !== null) cancelAnimationFrame(seekPreviewFrameRef.current);
      seekPreviewFrameRef.current = null;
    };
  }, []);

  useEffect(() => {
    AsyncStorage.getItem("one.hiddenTrackIds.v1").then((stored) => {
      if (stored) setHiddenTrackIds(parseStoredStringArray(stored));
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    void AsyncStorage.setItem("one.hiddenTrackIds.v1", JSON.stringify(hiddenTrackIds)).catch(() => undefined);
  }, [hiddenTrackIds]);

  useEffect(() => {
    AsyncStorage.getItem("one.favoriteTrackIds.v1").then((stored) => {
      if (stored) setFavoriteTrackIds(parseStoredStringArray(stored));
    }).catch(() => undefined);
  }, []);

  useEffect(() => {
    void AsyncStorage.setItem("one.favoriteTrackIds.v1", JSON.stringify(favoriteTrackIds)).catch(() => undefined);
  }, [favoriteTrackIds]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let cancelled = false;
    const nativeRoute = NativeModules.OneAudioMetadata as {
      getAudioRoute?: () => Promise<{ connected?: boolean; type?: string }>;
    } | undefined;
    const applyRoute = (event: { connected?: boolean } | undefined) => {
      const connected = event?.connected === true;
      const wasConnected = audioRouteConnectedRef.current;
      audioRouteConnectedRef.current = connected;
      if (!connected && wasConnected && statusRef.current.playing) {
        audioPlayer.pause();
      }
    };
    const subscription = DeviceEventEmitter.addListener("oneAudioRouteChanged", applyRoute);
    void nativeRoute?.getAudioRoute?.().then((route) => { if (!cancelled) applyRoute(route); }).catch(() => undefined);
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [audioPlayer]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: "doNotMix",
      interruptionModeAndroid: "doNotMix",
    }).catch(() => undefined);
    // A música continua tocando ao pressionar Home.
  }, []);

  const progressWidth = useRef(1);
  const seekStartTime = useRef(0);
  const seekPreviewRef = useRef<number | null>(null);
  const seekPreviewFrameRef = useRef<number | null>(null);
  const mediaControlRef = useRef<typeof import("expo-media-control") | null>(null);
  const removeMediaListenerRef = useRef<(() => void) | null>(null);
  const mediaControlInitRef = useRef<Promise<void> | null>(null);
  const mediaControlEnabledRef = useRef(false);
  const mediaControlMountedRef = useRef(true);
  const lastMediaPositionRef = useRef<{ trackId: string; playing: boolean; position: number; rate: number } | null>(null);
  const syncMediaSessionRef = useRef<() => void>(() => undefined);
  const playbackTransitionRef = useRef(false);
  const audioSourceTrackRef = useRef<Track | null>(null);
  const mediaMetadataQueueRef = useRef(Promise.resolve());
  const mediaPlaybackStateQueueRef = useRef(Promise.resolve());
  const skipRef = useRef<(direction: 1 | -1, openPlayer?: boolean) => void>(() => undefined);
  const seekFromMediaControlRef = useRef<(position: number) => void>(() => undefined);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem("one.playbackSettings"),
      AsyncStorage.getItem("one.playbackResume.v1"),
    ]).then(([settingsValue, resumeValue]) => {
      if (settingsValue) {
        const settings = parseStoredJson(settingsValue, {} as { playMode?: PlaybackMode; playbackSpeed?: number });
        setPlayMode(settings.playMode === "auto" || settings.playMode === "repeat" ? settings.playMode : "off");
        setPlaybackSpeed(normalizePlaybackSpeed(settings.playbackSpeed ?? 1));
      }
      if (resumeValue) {
        const resume = parseStoredJson(resumeValue, {} as Partial<PlaybackResume>);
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
    if (!settingsLoaded) return;
    AsyncStorage.setItem("one.playbackSettings", JSON.stringify({ playMode, playbackSpeed })).catch(() => undefined);
  }, [playMode, playbackSpeed, settingsLoaded]);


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
      setAppState(nextState);
      debugMediaControl(`app state: ${nextState} track=${activeTrackRef.current?.id ?? "none"} playing=${statusRef.current?.playing ?? false} position=${statusRef.current?.currentTime ?? 0} duration=${statusRef.current?.duration ?? 0}`);
      if (nextState === "background" || nextState === "inactive") {
        void savePlaybackResume();
        syncMediaSessionRef.current();
      }
      if (nextState === "background" && statusRef.current?.playing) {
        void setIsAudioActiveAsync(true).catch(() => undefined);
      }
      if (nextState === "active") {
        void setIsAudioActiveAsync(true).then(() => syncMediaSessionRef.current()).catch(() => syncMediaSessionRef.current());
      }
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
    void playTrackRef.current(resumeTrack, { openPlayer: false, autoPlay: false, resumePosition: true });
  }, [resumeStateLoaded, tracks]);

  useEffect(() => {
    if (!activeTrack || !currentPlaybackDuration) return;
    // didJustFinish is emitted by ExoPlayer even when the app is backgrounded;
    // the position fallback keeps this compatible with older expo-audio builds.
    const trackFinished = status?.didJustFinish === true || currentPlaybackTime >= currentPlaybackDuration - 0.25;
    if (trackFinished && !endHandled.current) {
      endHandled.current = true;
      const playbackQueue = selectedFolderRef.current?.tracks.length ? selectedFolderRef.current.tracks : tracks;
      if (playMode === "repeat" || playbackQueue.length <= 1) {
        void playTrackRef.current(activeTrack, { openPlayer: false, autoPlay: true });
      } else {
        const currentIndex = playbackQueue.findIndex((track) => track.id === activeTrack.id);
        const hasNextTrack = currentIndex >= 0 && currentIndex < playbackQueue.length - 1;
        if (hasNextTrack) void skipRef.current(1, false);
        else audioPlayer.pause();
      }
    }
    if (!trackFinished && currentPlaybackTime < currentPlaybackDuration - 1) endHandled.current = false;
  }, [currentPlaybackTime, currentPlaybackDuration, status?.didJustFinish, activeTrack, playMode, tracks, audioPlayer]);

  async function preloadCovers(items: Track[]) {
    const scanId = ++coverScanId.current;
    const pending = items.filter((track) => !track.coverUri && track.assetId && Platform.OS !== "web");
    const stored = await AsyncStorage.getItem("one.coverCache.v2").catch(() => null);
    let cache: Record<string, string> = {};
    cache = parseStoredRecord<Record<string, string>>(stored);

    for (let start = 0; start < pending.length; start += 3) {
      if (scanId !== coverScanId.current) return;
      const batch = pending.slice(start, start + 3);
      const resolvedCovers = await Promise.all(batch.map(async (track) => {
        try {
          const coverUri = cache[track.id] ?? await readEmbeddedCover(track.uri);
          if (!coverUri || scanId !== coverScanId.current) return;
          cache[track.id] = coverUri;
          return { id: track.id, coverUri };
        } catch {
          // Uma faixa sem capa não interrompe o pré-carregamento das demais.
        }
      }));
      if (scanId !== coverScanId.current) return;
      const coverMap = new Map(resolvedCovers.filter((item): item is { id: string; coverUri: string } => Boolean(item)).map((item) => [item.id, item.coverUri]));
      if (coverMap.size > 0) {
        setTracks((current) => current.map((item) => {
          const coverUri = coverMap.get(item.id);
          return coverUri ? { ...item, coverUri } : item;
        }));
        setActiveTrack((current) => {
          if (!current) return current;
          const coverUri = coverMap.get(current.id);
          return coverUri ? { ...current, coverUri } : current;
        });
      }
      await AsyncStorage.setItem("one.coverCache.v2", JSON.stringify(cache)).catch(() => undefined);
      await new Promise<void>((resolve) => setTimeout(resolve, 24));
    }
  }

  const refreshLibrary = useCallback(async (manual = false) => {
    if (libraryRefreshInFlight.current) return;
    const refreshId = ++libraryRefreshId.current;
    libraryRefreshInFlight.current = true;
    coverScanId.current += 1;
    const isCurrentRefresh = () => screenMountedRef.current && refreshId === libraryRefreshId.current;
    if (manual) setRefreshing(true);
    else setLoading(true);
    try {
      if (Platform.OS === "web") {
        setTracks([]);
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "doNotMix", interruptionModeAndroid: "doNotMix" });
      await APP_LOGO_ASSET.downloadAsync();
      await setIsAudioActiveAsync(true);
      const permission = await MediaLibrary.requestPermissionsAsync(false, ["audio"]);
      if (!permission.granted) {
        setTracks([]);
        return;
      }
      if (Platform.OS === "android") {
        await Notifications.requestPermissionsAsync().catch(() => undefined);
      }
      const audioAssets: MediaLibrary.Asset[] = [];
      let audioPage = await MediaLibrary.getAssetsAsync({ first: 100, mediaType: ["audio"], sortBy: ["modificationTime"] });
      audioAssets.push(...audioPage.assets);
      while (audioPage.hasNextPage) {
        audioPage = await MediaLibrary.getAssetsAsync({ after: audioPage.endCursor, first: 100, mediaType: ["audio"], sortBy: ["modificationTime"] });
        audioAssets.push(...audioPage.assets);
      }
      if (!isCurrentRefresh()) return;
      const storedCovers = await AsyncStorage.getItem("one.coverCache.v2").catch(() => null);
      let coverCache: Record<string, string> = {};
      coverCache = parseStoredRecord<Record<string, string>>(storedCovers);
      const storedMetadata = await AsyncStorage.getItem("one.metadataCache.v2").catch(() => null);
      let metadataCache: Record<string, { uri: string; title: string; artist: string; album?: string; coverUri?: string; dominantColor?: string; coverColors?: string[]; bitrateMbps?: number }> = {};
      metadataCache = parseStoredRecord<typeof metadataCache>(storedMetadata);
      const baseTracks: Track[] = audioAssets.map((asset) => {
        const cached = metadataCache[asset.id];
        const metadata = parseTrackMetadata(asset.filename, cached?.artist || (asset as unknown as { artist?: string }).artist, cached?.title);
        return {
          id: asset.id,
          title: cached?.title ?? metadata.title,
          artist: cached?.artist ?? metadata.artist,
          album: cached?.album,
          uri: asset.uri,
          duration: asset.duration,
          assetId: asset.id,
          coverUri: cached?.coverUri ?? coverCache[asset.id],
          dominantColor: cached?.dominantColor,
          coverColors: cached?.coverColors,
          bitrateMbps: cached?.bitrateMbps,
        };
      });
      setTracks(baseTracks);
      const enrichedTracks: Track[] = [];
      // Keep metadata work concurrent in small groups, but publish to React in
      // larger batches so a large library does not trigger one render per file.
      for (let start = 0; start < audioAssets.length; start += 8) {
        const batch = audioAssets.slice(start, start + 8);
        const enriched = await Promise.all(batch.map(async (asset) => {
          if (!isCurrentRefresh()) return null;
          const info = await MediaLibrary.getAssetInfoAsync(asset.id).catch(() => undefined);
          const localUri = info?.localUri ?? asset.uri;
          const cached = metadataCache[asset.id];
          if (cached?.uri === localUri && cached.bitrateMbps !== undefined) {
            return { id: asset.id, title: cached.title, artist: cached.artist, album: cached.album, uri: localUri, duration: asset.duration, assetId: asset.id, coverUri: cached.coverUri ?? coverCache[asset.id], dominantColor: cached.dominantColor, coverColors: cached.coverColors, bitrateMbps: cached.bitrateMbps } satisfies Track;
          }
          const embedded = await readEmbeddedAudioMetadata(localUri);
          const metadata = parseTrackMetadata(asset.filename, embedded?.artist || (asset as unknown as { artist?: string }).artist, embedded?.title);
          const enrichedTrack = { id: asset.id, title: metadata.title, artist: metadata.artist, album: embedded?.album, uri: localUri, duration: asset.duration, assetId: asset.id, coverUri: embedded?.coverUri ?? coverCache[asset.id], dominantColor: embedded?.dominantColor, coverColors: embedded?.coverColors, bitrateMbps: bitrateToMbps(embedded?.bitrate) } satisfies Track;
          metadataCache[asset.id] = { uri: localUri, title: enrichedTrack.title, artist: enrichedTrack.artist, album: enrichedTrack.album, coverUri: enrichedTrack.coverUri, dominantColor: enrichedTrack.dominantColor, coverColors: enrichedTrack.coverColors, bitrateMbps: enrichedTrack.bitrateMbps };
          return enrichedTrack;
        }));
        if (!isCurrentRefresh()) return;
        const validEnriched = enriched.filter((item): item is Exclude<typeof item, null> => item !== null) as Track[];
        const enrichedById = new Map(validEnriched.map((item) => [item.id, item]));
        enrichedTracks.push(...validEnriched);
        setTracks((current) => current.map((track) => enrichedById.get(track.id) ?? track));
        setActiveTrack((current) => {
          if (!current) return current;
          const updated = enrichedById.get(current.id);
          return updated ? { ...current, ...updated } : current;
        });
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      void AsyncStorage.setItem("one.metadataCache.v2", JSON.stringify(metadataCache)).catch(() => undefined);
      void preloadCoversRef.current(enrichedTracks);
    } catch {
      if (!manual) setTracks([]);
    } finally {
      libraryRefreshInFlight.current = false;
      if (!screenMountedRef.current) return;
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
    mediaControlMountedRef.current = true;

    async function initializeMediaControls() {
      if (mediaControlInitRef.current) return mediaControlInitRef.current;
      const initialization = (async () => {
        try {
          const mediaControl = await import("expo-media-control");
          mediaControlRef.current = mediaControl;

          // Always remove the previous notification/session before recreating
          // it, including after a JS reload where the ref starts empty.
          await mediaControl.MediaControl.disableMediaControls().catch(() => undefined);
          mediaControlEnabledRef.current = false;
          debugMediaControl("reset: previous media notification removed");

          // Recreate the media notification from a clean state so Android
          // cannot retain stale actions, artwork, or track metadata.
          await mediaControl.MediaControl.enableMediaControls({
              capabilities: [mediaControl.Command.PREVIOUS_TRACK, mediaControl.Command.PLAY, mediaControl.Command.PAUSE, mediaControl.Command.NEXT_TRACK, mediaControl.Command.STOP, mediaControl.Command.SEEK],
              compactCapabilities: [mediaControl.Command.PREVIOUS_TRACK, mediaControl.Command.PLAY, mediaControl.Command.NEXT_TRACK],
              notification: { color: "#28143f", showWhenClosed: true },
            });
          mediaControlEnabledRef.current = true;
          debugMediaControl("initialized from clean notification state");

          if (!mediaControlMountedRef.current) {
            mediaControlEnabledRef.current = false;
            debugMediaControl("disabled before initialization completed");
            await mediaControl.MediaControl.disableMediaControls().catch(() => undefined);
            return;
          }

          if (!removeMediaListenerRef.current) {
            removeMediaListenerRef.current = mediaControl.MediaControl.addListener((event) => {
              const command = String(event.command);
              debugMediaControl(`command received=${command} track=${activeTrackRef.current?.id ?? "none"} playing=${statusRef.current?.playing ?? false}`);
              if (event.command === mediaControl.Command.NEXT_TRACK || command === "nextTrack" || command === "next") {
                void skipRef.current(1, false);
              } else if (event.command === mediaControl.Command.PREVIOUS_TRACK || command === "previousTrack" || command === "previous") {
                void skipRef.current(-1, false);
              } else if (event.command === mediaControl.Command.PLAY || command === "play") {
                void setIsAudioActiveAsync(true).catch(() => undefined);
                if (!statusRef.current?.playing) void audioPlayer.play();
              } else if (event.command === mediaControl.Command.PAUSE || command === "pause") {
                if (statusRef.current?.playing) void audioPlayer.pause();
              } else if (command === "playPause") {
                void setIsAudioActiveAsync(true).catch(() => undefined);
                if (statusRef.current?.playing) void audioPlayer.pause();
                else void audioPlayer.play();
              } else if (event.command === mediaControl.Command.STOP || command === "stop") {
                audioPlayer.pause();
                if (statusRef.current?.isLoaded) void audioPlayer.seekTo(0).catch(() => undefined);
              } else if (event.command === mediaControl.Command.SEEK || command === "seek") {
                const position = Number(event.data?.position);
                if (Number.isFinite(position) && position >= 0) seekFromMediaControlRef.current(position);
              }
            });
            debugMediaControl("listener registered");
          }
        } catch {
          // O módulo só fica disponível após um build nativo; o Expo Go continua usando expo-audio.
          debugMediaControl("native module unavailable; Expo Go fallback remains active");
        } finally {
          mediaControlInitRef.current = null;
        }
      })();
      mediaControlInitRef.current = initialization;
      return initialization;
    }
    void initializeMediaControls();
    return () => {
      mediaControlMountedRef.current = false;
      removeMediaListenerRef.current?.();
      removeMediaListenerRef.current = null;
      if (mediaControlEnabledRef.current) {
        mediaControlEnabledRef.current = false;
        debugMediaControl("disabled");
        void mediaControlRef.current?.MediaControl.disableMediaControls().catch(() => undefined);
      }
    };
  }, [audioPlayer]);

  const visibleTracks = useMemo(() => {
    const availableTracks = tracks.filter((track) => !hiddenTrackIds.includes(track.id));
    const query = searchQuery.trim().toLowerCase();
    if (!query) return availableTracks;
    return availableTracks.filter((track) => `${track.title} ${track.artist}`.toLowerCase().includes(query));
  }, [hiddenTrackIds, tracks, searchQuery]);
  const folders = useMemo<TrackFolder[]>(() => {
    const albumGroups = new Map<string, Track[]>();
    visibleTracks.forEach((track) => {
      const artistKey = normalizeArtistKey(track.artist);
      albumGroups.set(artistKey, [...(albumGroups.get(artistKey) ?? []), track]);
    });
    const albumFolders = Array.from(albumGroups.entries()).map(([artistKey, items]) => ({
      id: `artist-${artistKey}`,
      title: items[0]?.artist.trim() || "Artista desconhecido",
      subtitle: `${items.length} ${items.length === 1 ? "faixa" : "faixas"}`,
      tracks: items,
      icon: "album" as const,
    }));
    return [
      { id: "all", title: "Músicas", subtitle: `${visibleTracks.length} faixas`, tracks: visibleTracks, icon: "library-music" },
      { id: "favorites", title: "Favoritas", subtitle: `${favoriteTrackIds.length} salvas`, tracks: visibleTracks.filter((track) => favoriteTrackIds.includes(track.id)), icon: "star" },
      ...albumFolders,
    ];
  }, [favoriteTrackIds, visibleTracks]);

  const selectedFolderId = selectedFolder?.id;
  useEffect(() => {
    if (!selectedFolderId) return;
    const refreshedFolder = folders.find((folder) => folder.id === selectedFolderId) ?? null;
    setSelectedFolder(refreshedFolder);
    selectedFolderRef.current = refreshedFolder;
  }, [folders, selectedFolderId]);

  async function removeTrackFromLibrary(track: Track) {
    if (Platform.OS !== "web" && track.assetId) {
      try {
        const deleted = await MediaLibrary.deleteAssetsAsync([track.assetId]);
        if (!deleted) throw new Error("MediaLibrary did not delete the asset");
      } catch {
        Alert.alert("Não foi possível excluir", "O Android não autorizou a exclusão desta música. Tente novamente e confirme a permissão do sistema.");
        return;
      }
    }
    if (activeTrack?.id === track.id) playOperationId.current += 1;
    setActionTrack(null);
    setTracks((items) => items.filter((item) => item.id !== track.id));
    setHiddenTrackIds((items) => items.includes(track.id) ? items : [...items, track.id]);
    if (activeTrack?.id === track.id) {
      audioPlayer.pause();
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

  function toggleFavorite(track: Track) {
    setFavoriteTrackIds((items) => items.includes(track.id) ? items.filter((id) => id !== track.id) : [...items, track.id]);
  }

  function setPlaybackRateWithPitch(rate: number) {
    applyPlaybackRateWithPitchShift(audioPlayer, rate);
  }

  async function playAudioWithRetry(isCurrentOperation?: () => boolean): Promise<boolean> {
    return ensureNativePlaybackStarted({
      play: () => audioPlayer.play(),
      isPlaying: () => audioPlayer.currentStatus?.playing === true,
      isCurrent: isCurrentOperation,
    });
  }

  const syncMediaControlMetadata = useCallback((track: Track, duration = 0) => {
    if (Platform.OS === "web") return;
    const mediaControl = mediaControlRef.current;
    if (!mediaControl) return;
    debugMediaControl(`metadata track=${track.id} title=${track.title} artwork=${track.coverUri ? "yes" : "fallback"} duration=${duration || track.duration || 0}`);
    mediaMetadataQueueRef.current = mediaMetadataQueueRef.current
      .catch(() => undefined)
      .then(() => {
        // A queued cover/title update can outlive a background skip. Compare it
        // with the track actually installed in ExoPlayer immediately before
        // publishing, so a late render can never restore old lock-screen data.
        const current = activeTrackRef.current;
        if (!current || current.id !== track.id || current.title !== track.title || current.artist !== track.artist || current.coverUri !== track.coverUri) return;
        return mediaControl.MediaControl.updateMetadata({
          title: track.title,
          artist: track.artist,
          album: "one",
          artwork: { uri: track.coverUri ?? APP_LOGO_URI },
          duration: duration || track.duration || 0,
          color: "#28143f",
          colorized: true,
        });
      })
      .catch(() => undefined);
  }, []);

  syncMediaSessionRef.current = () => {
    const track = activeTrackRef.current;
    const currentStatus = audioPlayer.currentStatus;
    const mediaControl = mediaControlRef.current;
    if (!track || !currentStatus?.isLoaded || !mediaControl) return;
    const position = currentStatus.currentTime || 0;
    const playing = currentStatus.playing === true;
    const duration = currentStatus.duration || track.duration || 0;
    debugMediaControl(`sync session track=${track.id} playing=${playing} position=${position} duration=${duration}`);
    if (playbackTransitionRef.current) return;
    syncMediaControlMetadata(track, duration);
    mediaPlaybackStateQueueRef.current = mediaPlaybackStateQueueRef.current
      .catch(() => undefined)
      .then(() => mediaControl.MediaControl.updatePlaybackState(
        playing ? mediaControl.PlaybackState.PLAYING : mediaControl.PlaybackState.PAUSED,
        position,
        playing ? playbackSpeedRef.current : 0,
      ))
      .catch(() => undefined);
  };

  async function playTrack(track: Track, options: PlayTrackOptions = {}) {
    debugMediaControl(`track change requested id=${track.id} title=${track.title} autoPlay=${options.autoPlay !== false} openPlayer=${options.openPlayer !== false}`);
    requestedTrackRef.current = track;
    const previouslyLoadedTrack = audioSourceTrackRef.current;
    const operationId = ++playOperationId.current;
    const isCurrentOperation = () => operationId === playOperationId.current;
    const shouldPlay = options.autoPlay !== false;
    playbackTransitionRef.current = true;
    try {
      // A saved position is only valid when restoring the app session. Normal
      // track changes (including auto-next and repeat) must always start at 0.
      const savedResume = options.resumePosition && playbackResumeRef.current?.trackId === track.id
        ? playbackResumeRef.current
        : null;
      const targetSpeed = normalizePlaybackSpeed(savedResume?.speed ?? playbackSpeedRef.current);
      // Assets can expose a content URI before MediaLibrary resolves the local file.
      // Resolve it on demand so a freshly scanned track is playable on the first tap.
      let uri = track.uri;
      if (Platform.OS !== "web" && track.assetId && (!uri || uri.startsWith("content://") || uri.startsWith("ph://"))) {
        const info = await MediaLibrary.getAssetInfoAsync(track.assetId).catch(() => undefined);
        if (!isCurrentOperation()) return;
        uri = info?.localUri ?? uri;
      }
      if (!uri) { playbackTransitionRef.current = false; requestedTrackRef.current = activeTrackRef.current; return; }
      const nextTrack = { ...track, uri };
      const coverPromise = track.coverUri ? Promise.resolve(track.coverUri) : readEmbeddedCover(uri);
      if (!isCurrentOperation()) return;
      // Keep notification metadata tied to the source actually loaded by the
      // native player instead of the requested (but not yet audible) track.

      // ExoPlayer does not safely accept overlapping replace calls. A quick
      // next/previous sequence used to let stale operations replace the source
      // while a newer one was still preparing, which could kill the Android app.
      const replaceTask = sourceTransitionQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          if (!isCurrentOperation()) return;
          if (shouldPlay) await setIsAudioActiveAsync(true).catch(() => undefined);
          audioPlayer.pause();
          const previousSnapshot = audioPlayer.currentStatus;
          debugMediaControl(`player replace id=${track.id} uri=${uri}`);
          const sourceReady = await waitForReplacedSource({
            replace: () => audioPlayer.replace({ uri }),
            getStatus: () => audioPlayer.currentStatus,
            subscribe: (listener) => audioPlayer.addListener("playbackStatusUpdate", listener),
            isCurrent: isCurrentOperation,
            timeoutMs: 15_000,
            pollMs: 100,
          });
          if (!sourceReady) throw new Error("A faixa nova não chegou ao estado pronto do player nativo.");
          debugMediaControl(`native source ready id=${track.id} previous=${previousSnapshot?.playbackState ?? "unknown"}`);
        });
      sourceTransitionQueueRef.current = replaceTask.catch(() => undefined);
      await replaceTask;
      if (!isCurrentOperation()) return;
      activeTrackRef.current = nextTrack;
      audioSourceTrackRef.current = nextTrack;
      requestedTrackRef.current = nextTrack;
      endHandled.current = false;
      setPlaybackSpeed(targetSpeed);
      setPlaybackRateWithPitch(targetSpeed);
      if (savedResume && savedResume.position > 0.5) {
        const duration = audioPlayer.duration || nextTrack.duration || 0;
        const resumePosition = duration > 1 ? Math.min(savedResume.position, Math.max(0, duration - 0.05)) : savedResume.position;
        await audioPlayer.seekTo(resumePosition).catch(() => undefined);
        if (!isCurrentOperation()) return;
      }
      if (!isCurrentOperation()) return;
      if (options.openPlayer !== false) openPlayer();
      // Publish the selected source before waiting for background playback to
      // confirm. Notification controls must stop showing the previous track
      // even if Android takes a moment to acknowledge the native play command.
      playbackTransitionRef.current = false;
      setActiveTrack(nextTrack);
      syncMediaControlMetadata(nextTrack, audioPlayer.duration || nextTrack.duration || 0);
      if (shouldPlay && !(await playAudioWithRetry(isCurrentOperation))) {
        throw new Error("O player nativo carregou a faixa, mas não confirmou a reprodução.");
      }
      syncMediaSessionRef.current();
      debugMediaControl(`track active id=${nextTrack.id} playing=${statusRef.current?.playing ?? false} position=${statusRef.current?.currentTime ?? 0} duration=${audioPlayer.duration || nextTrack.duration || 0}`);

      const coverUri = await coverPromise;
      if (!isCurrentOperation()) return;
      if (coverUri) {
        const trackWithCover = { ...nextTrack, coverUri };
        activeTrackRef.current = trackWithCover;
        setActiveTrack((current) => current?.id === track.id ? trackWithCover : current);
        setTracks((current) => current.map((item) => item.id === track.id ? { ...item, coverUri } : item));
        syncMediaControlMetadata(trackWithCover, audioPlayer.duration || trackWithCover.duration || 0);
      }
    } catch {
      playbackTransitionRef.current = false;
      if (!isCurrentOperation()) return;
      const loadedTrack = audioSourceTrackRef.current;
      if (loadedTrack && audioPlayer.currentStatus?.isLoaded) {
        if (loadedTrack.id !== track.id) {
          activeTrackRef.current = loadedTrack;
          requestedTrackRef.current = loadedTrack;
          setActiveTrack(loadedTrack);
          syncMediaControlMetadata(loadedTrack, audioPlayer.currentStatus.duration || loadedTrack.duration || 0);
          if (options.autoPlay !== false) void playAudioWithRetry(isCurrentOperation);
        } else if (previouslyLoadedTrack && previouslyLoadedTrack.id !== track.id) {
          requestedTrackRef.current = previouslyLoadedTrack;
          void playTrack(previouslyLoadedTrack, { openPlayer: false, autoPlay: true });
        }
      } else if (previouslyLoadedTrack && previouslyLoadedTrack.id !== track.id) {
        requestedTrackRef.current = previouslyLoadedTrack;
        void playTrack(previouslyLoadedTrack, { openPlayer: false, autoPlay: true });
      }
    }
  }

  function applyPlaybackSpeed(speed: number) {
    const nextSpeed = normalizePlaybackSpeed(speed);
    playbackSpeedRef.current = nextSpeed;
    setPlaybackSpeed(nextSpeed);
    if (statusRef.current?.isLoaded) setPlaybackRateWithPitch(nextSpeed);
  }

  useEffect(() => {
    const mediaTrack = activeTrackRef.current;
    if (!mediaTrack || Platform.OS === "web" || !status?.isLoaded || playbackTransitionRef.current) return;
    // Use the ref here: during a remote skip React may still render the old
    // track for one frame and must not publish its artwork back to Android.
    syncMediaControlMetadata(mediaTrack, currentPlaybackDuration || mediaTrack.duration || 0);
  }, [activeTrack, activeTrack?.id, activeTrack?.title, activeTrack?.artist, activeTrack?.coverUri, currentPlaybackDuration, status?.isLoaded, syncMediaControlMetadata]);

  useEffect(() => {
    const mediaTrack = activeTrackRef.current;
    if (!mediaTrack || Platform.OS === "web" || !status?.isLoaded) return;
    const mediaControl = mediaControlRef.current;
    if (!mediaControl) return;
    const playing = status.playing;
    const position = currentPlaybackTime || 0;
    debugMediaControl(`playback state track=${mediaTrack.id} state=${playing ? "playing" : "paused"} position=${position} duration=${currentPlaybackDuration}`);
    const rate = playing ? playbackSpeedRef.current : 0;
    const previous = lastMediaPositionRef.current;
    if (previous && previous.trackId === mediaTrack.id && previous.playing === playing && previous.rate === rate && Math.abs(position - previous.position) < 1) return;
    lastMediaPositionRef.current = { trackId: mediaTrack.id, playing, position, rate };
    if (playbackTransitionRef.current) return;
    mediaPlaybackStateQueueRef.current = mediaPlaybackStateQueueRef.current
      .catch(() => undefined)
      .then(() => mediaControl.MediaControl.updatePlaybackState(
        playing ? mediaControl.PlaybackState.PLAYING : mediaControl.PlaybackState.PAUSED,
        position,
        rate,
      ))
      .catch(() => undefined);
  }, [activeTrack, activeTrack?.id, currentPlaybackDuration, currentPlaybackTime, playbackSpeed, status?.isLoaded, status?.playing]);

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

  togglePlayRef.current = useCallback(() => {
    if (!activeTrack) return;
    debugMediaControl(`play/pause requested track=${activeTrack.id} current=${status?.playing ? "playing" : "paused"}`);
    if (status?.playing) {
      audioPlayer.pause();
    } else {
      if (status?.duration > 0 && status.currentTime >= status.duration - 0.25) {
        audioPlayer.seekTo(0);
      }
      audioPlayer.play();
    }
  }, [activeTrack, audioPlayer, status?.currentTime, status?.duration, status?.playing]);

  function publishSeekPreview(value: number | null) {
    seekPreviewRef.current = value;
    if (seekPreviewFrameRef.current !== null) return;
    seekPreviewFrameRef.current = requestAnimationFrame(() => {
      seekPreviewFrameRef.current = null;
      setSeekPreviewTime(seekPreviewRef.current);
    });
  }

  const seekResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 4 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderGrant: (event, gesture) => {
      const duration = statusRef.current?.duration || activeTrack?.duration || 0;
      // PanResponder may grant only after the horizontal threshold is crossed;
      // subtract the already-travelled delta so the preview starts at touch-down.
      const locationX = Math.max(0, (event.nativeEvent.locationX ?? 0) - gesture.dx);
      const tappedTime = duration && progressWidth.current ? Math.max(0, Math.min(duration, (locationX / progressWidth.current) * duration)) : 0;
      seekStartTime.current = tappedTime;
      setSeekActive(true);
      publishSeekPreview(tappedTime);
    },
    onPanResponderMove: (_, gesture) => {
      const duration = statusRef.current?.duration || activeTrack?.duration || 0;
      if (!duration || !progressWidth.current) return;
      const nextTime = Math.max(0, Math.min(duration, seekStartTime.current + (gesture.dx / progressWidth.current) * duration));
      publishSeekPreview(nextTime);
    },
    onPanResponderRelease: () => {
      const finalTime = seekPreviewRef.current;
      if (finalTime !== null) {
        audioPlayer.seekTo(finalTime);
      }
      seekStartTime.current = finalTime ?? statusRef.current?.currentTime ?? seekStartTime.current;
      publishSeekPreview(null);
      setSeekActive(false);
    },
    onPanResponderTerminate: () => {
      seekStartTime.current = statusRef.current?.currentTime ?? seekStartTime.current;
      publishSeekPreview(null);
      setSeekActive(false);
    },
  }), [activeTrack?.duration, audioPlayer]);

  function skip(direction: 1 | -1, openPlayer = true) {
    ignoreCoverTapUntilRef.current = Date.now() + 520;
    const currentTrack = requestedTrackRef.current ?? activeTrackRef.current;
    debugMediaControl(`skip requested direction=${direction > 0 ? "next" : "previous"} from=${currentTrack?.id ?? "none"}`);
    const folderTracks = selectedFolderRef.current?.tracks ?? [];
    const availableTracks = folderTracks.length > 0 ? folderTracks : tracksRef.current;
    if (!currentTrack) return;
    if (availableTracks.length <= 1) {
      syncMediaControlMetadata(currentTrack, currentTrack.duration || 0);
      void playTrack(currentTrack, { openPlayer, autoPlay: true });
      return;
    }
    const index = availableTracks.findIndex((track) => track.id === currentTrack.id);
    const safeIndex = index >= 0 ? index : 0;
    const nextIndex = (safeIndex + direction + availableTracks.length) % availableTracks.length;
    const nextTrack = availableTracks[nextIndex];
    // Advance the ref immediately so consecutive notification taps calculate
    // from the latest requested track instead of the still-rendering old one.
    requestedTrackRef.current = nextTrack;
    trackSwitchProgress.stopAnimation();
    trackSwitchProgress.setValue(0.94);
    Animated.spring(trackSwitchProgress, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
    void playTrack(nextTrack, { openPlayer, autoPlay: true });
  }
  playTrackRef.current = playTrack;
  skipRef.current = skip;

  const activeCover = useMemo(
    () => activeTrack?.coverUri ? { uri: activeTrack.coverUri } : USER_LOGO,
    [activeTrack?.coverUri],
  );
  useEffect(() => {
    const uri = activeTrack?.coverUri;
    if (!uri) return;
    void Image.prefetch(uri).catch(() => false);
  }, [activeTrack?.coverUri]);
  const playerMetaGlassButton = { backgroundColor: "transparent", borderColor: "transparent", borderWidth: 0 };
  const searchWidth = Math.min(250, Math.max(132, windowWidth - insets.left - insets.right - 44));
  const progressDuration = status?.duration || activeTrack?.duration || 1;
  const displayedCurrentTime = seekPreviewTime ?? status?.currentTime ?? 0;
  const progressPercent = Math.max(0, Math.min(100, (displayedCurrentTime / progressDuration) * 100));
  const playerCoverTopMargin = isLandscape ? 0 : isCompactWidth ? 82 : 126;
  const playerTransportSpacing = Math.max(158, Math.min(204, windowHeight * 0.23));
  const playerBottomInset = insets.bottom + 8;
  const lyricsProgressTop = isLandscape
    ? Math.max(insets.top + 52, windowHeight - insets.bottom - 96)
    : Math.min(Math.max(300, windowHeight * 0.68), windowHeight - insets.bottom - 210);
  const lyricsPanelTop = isLandscape ? insets.top + 44 : Math.max(insets.top + 88, windowHeight * 0.13);
  const lyricsPanelBottom = isLandscape ? insets.bottom + 122 : Math.max(insets.bottom + 80, windowHeight - lyricsProgressTop + 44);
  const primaryPlayerOpacity = lyricsReveal.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const lyricsPanelOpacity = lyricsReveal.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });

  useEffect(() => {
    Animated.spring(playerListReveal, { toValue: playerListMode ? 1 : 0, useNativeDriver: true, speed: 18, bounciness: 4 }).start();
  }, [playerListMode, playerListReveal]);
  useEffect(() => {
    Animated.timing(primaryControlsOpacity, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [primaryControlsOpacity]);

  useEffect(() => {
    Animated.spring(coverScale, {
      toValue: status?.playing ? 1 : 0.95,
      useNativeDriver: true,
      speed: 18,
      bounciness: 4,
    }).start();
  }, [coverScale, status?.playing]);

  // Keep the lookup stable when only non-lyric fields (such as the cover) update.
  const lyricsTrackId = activeTrack?.id;
  const lyricsTrackTitle = activeTrack?.title;
  const lyricsTrackArtist = activeTrack?.artist;
  const lyricsTrackAlbum = activeTrack?.album;
  const lyricsTrackDuration = activeTrack?.duration;
  const lyricsTrack = useMemo(() => lyricsTrackId && lyricsTrackTitle ? {
    title: lyricsTrackTitle,
    artist: lyricsTrackArtist ?? "",
    album: lyricsTrackAlbum,
    duration: lyricsTrackDuration,
  } : null, [lyricsTrackId, lyricsTrackTitle, lyricsTrackArtist, lyricsTrackAlbum, lyricsTrackDuration]);

  useEffect(() => {
    setShowLyrics(false);
    setPlayerListMode(null);
    setLyrics(null);
    setLyricsError(null);
    setLyricsLoading(false);
  }, [activeTrack?.id]);

  useEffect(() => {
    if (!lyricsTrack) {
      setLyrics(null);
      setLyricsError(null);
      setLyricsLoading(false);
      return undefined;
    }
    const requestId = ++lyricsRequestId.current;
    let cancelled = false;
    setLyricsError(null);
    setLyricsLoading(true);
    void loadLyricsForTrack(lyricsTrack)
      .then((result) => {
        if (cancelled || requestId !== lyricsRequestId.current) return;
        setLyrics(result);
        setLyricsError(result ? null : "O LRCLIB não encontrou letras para esta faixa.");
      })
      .catch((error: unknown) => {
        if (cancelled || requestId !== lyricsRequestId.current) return;
        setLyrics(null);
        setLyricsError(error instanceof Error ? error.message : "Não foi possível buscar letras no LRCLIB.");
      })
      .finally(() => {
        if (!cancelled && requestId === lyricsRequestId.current) setLyricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lyricsTrack, lyricsReloadAttempt]);

  useEffect(() => {
    if (!coverLayout || !lyricsHeaderLayout) return;
    const miniCoverSize = 36;
    const actualCoverSize = Math.min(playerCoverSize, coverLayout.width, coverLayout.height);
    const coverCenterX = coverLayout.x + coverLayout.width / 2;
    const coverCenterY = coverLayout.y + coverLayout.height / 2;
    const targetLayout = playerListMode ? playerListHeaderLayout : lyricsHeaderLayout;
    const targetCenterX = targetLayout ? targetLayout.x + 28 : lyricsHeaderLayout.x + 28;
    const targetCenterY = playerListMode && targetLayout
      ? lyricsPanelTop - 48 + targetLayout.y + targetLayout.height / 2
      : lyricsHeaderLayout.y + lyricsHeaderLayout.height / 2;
    const showPanel = showLyrics || Boolean(playerListMode);
    Animated.parallel([
      Animated.spring(lyricsCoverScale, {
        toValue: showPanel ? miniCoverSize / Math.max(1, actualCoverSize) : 1,
        useNativeDriver: true,
        speed: 16,
        bounciness: 3,
      }),
      Animated.spring(coverTranslateX, {
        toValue: showPanel ? targetCenterX - coverCenterX : 0,
        useNativeDriver: true,
        speed: 16,
        bounciness: 3,
      }),
      Animated.spring(coverTranslateY, {
        toValue: showPanel ? targetCenterY - coverCenterY : 0,
        useNativeDriver: true,
        speed: 16,
        bounciness: 3,
      }),
      Animated.timing(lyricsReveal, {
        toValue: showLyrics ? 1 : 0,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [coverLayout, coverTranslateX, coverTranslateY, lyricsCoverScale, lyricsHeaderLayout, lyricsPanelTop, lyricsReveal, playerCoverSize, playerListHeaderLayout, playerListMode, showLyrics]);

  return (
    <ScreenContainer edges={["bottom"]} containerClassName="bg-black">
        <View style={[styles.screen, isLandscape && styles.screenLandscape]}>
          {!isExpanded && <AmbientLights color={wallpaperTheme.accent} />}
          <View style={[styles.header, { justifyContent: "flex-end" }]}>
          <View style={styles.headerActions}>
            {searchOpen ? (
              <Animated.View style={[styles.searchBox, { width: searchWidth, backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder, opacity: searchReveal, transform: [{ translateX: searchReveal.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }, { scaleX: searchReveal.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }) }] }]}>
                <Pressable onPress={() => setSearchOpen(false)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Fechar pesquisa">
                  <MaterialIcons name="search" size={19} color={wallpaperTheme.accentText} />
                </Pressable>
                <TextInput
                  ref={searchInputRef}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  style={styles.searchInput}
                  accessibilityLabel="Pesquisar músicas"
                  returnKeyType="search"
                />
              </Animated.View>
            ) : (
                              <Pressable onPress={() => setSearchOpen(true)} style={({ pressed }) => [styles.searchButton, { backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }, pressed && { opacity: 0.65 }]} hitSlop={8} accessibilityRole="button" accessibilityLabel="Abrir pesquisa">
                <MaterialIcons name="search" size={21} color={wallpaperTheme.accentText} />

              </Pressable>
            )}
                      </View>
        </View>
        {loading ? <ActivityIndicator color="#fff" style={styles.loader} /> : visibleTracks.length === 0 ? (
          <ScrollView
            contentContainerStyle={styles.emptyRefresh}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshLibrary(true)} tintColor={wallpaperTheme.accentText} colors={[wallpaperTheme.accentText]} />}
          >
            <View style={styles.empty}><Text style={styles.emptyTitle}>Nada por aqui</Text></View>
          </ScrollView>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.libraryScroll}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshLibrary(true)} tintColor={wallpaperTheme.accentText} colors={[wallpaperTheme.accentText]} />}
          >
            <Text style={styles.libraryEyebrow}>SUA BIBLIOTECA</Text>
            <Text style={styles.libraryGroupTitle}>Músicas</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.folderRail}>
              {folders.filter((folder) => folder.id === "all").map((folder) => <TrackFolderCard key={folder.id} folder={folder} accent={wallpaperTheme.accentText} onPress={() => { setSelectedFolder(folder); selectedFolderRef.current = folder; if (folder.tracks[0]) void playTrack(folder.tracks[0]); }} onLongPress={() => { if (folder.tracks.length > 0) { setActionTrack(folder.tracks[0]); } }} />)}
            </ScrollView>
            <Text style={styles.libraryGroupTitle}>Playlists</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.folderRail}>
              {folders.filter((folder) => folder.id !== "all" && folder.id !== "favorites").map((folder) => <TrackFolderCard key={folder.id} folder={folder} accent={wallpaperTheme.accentText} onPress={() => { setSelectedFolder(folder); selectedFolderRef.current = folder; if (folder.tracks[0]) void playTrack(folder.tracks[0]); }} onLongPress={() => { if (folder.tracks.length > 0) { setActionTrack(folder.tracks[0]); } }} />)}
            </ScrollView>
            <Text style={styles.libraryGroupTitle}>Favoritas</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.folderRail}>
              {folders.filter((folder) => folder.id === "favorites").map((folder) => <TrackFolderCard key={folder.id} folder={folder} accent={wallpaperTheme.accentText} onPress={() => { setSelectedFolder(folder); selectedFolderRef.current = folder; if (folder.tracks[0]) void playTrack(folder.tracks[0]); }} onLongPress={() => { if (folder.tracks.length > 0) { setActionTrack(folder.tracks[0]); } }} />)}

            </ScrollView>
          </ScrollView>
        )}
        {activeTrack && !isExpanded && <Animated.View {...miniPlayerResponder.panHandlers} style={[styles.miniPlayerDock, { bottom: insets.bottom + 10, opacity: miniPlayerOpacity }]}>
          <Pressable onPress={openPlayer} style={styles.miniPlayerTouch} accessibilityRole="button" accessibilityLabel={`Abrir player: ${activeTrack.title}`}>
            {activeTrack.coverUri ? <Image source={{ uri: activeTrack.coverUri }} style={styles.miniPlayerCover} resizeMode="cover" /> : <View style={styles.miniPlayerCoverFallback}><Logo size={24} /></View>}
            <View style={styles.miniPlayerInfo}>
              <Text numberOfLines={1} style={styles.miniPlayerTitle}>{activeTrack.title}</Text>
              <Text numberOfLines={1} style={styles.miniPlayerArtist}>{activeTrack.artist}</Text>
            </View>
            <Pressable onPress={(event) => { event.stopPropagation(); togglePlayRef.current(); }} hitSlop={8} style={styles.miniPlayerPlay} accessibilityRole="button" accessibilityLabel={status?.playing ? "Pausar" : "Reproduzir"}>
              <PlayPauseGlyph playing={Boolean(status?.playing)} />
            </Pressable>
          </Pressable>
        </Animated.View>}
      </View>
      <Modal visible={isExpanded} transparent animationType="none" statusBarTranslucent onShow={() => { if (playerDismissInProgress.current) return; playerDismissInProgressValue.value = 0; if (openFromMiniGesture.current) { openFromMiniGesture.current = false; playerDismissOffset.value = withSpring(0, { damping: 20, stiffness: 180, mass: 0.85 }); return; } playerDismissOffset.value = windowHeight; playerDismissOffset.value = withSpring(0, { damping: 20, stiffness: 180, mass: 0.85 }); }} onRequestClose={closePlayerFromSystemBack}>
        <View pointerEvents="box-none" style={styles.playerModalRoot}><ReanimatedAnimated.View {...playerVerticalResponder.panHandlers} style={[styles.playerScreen, { backgroundColor: "#000", paddingTop: 0, paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }, playerDismissAnimatedStyle]}><SpicyDynamicBackground style={StyleSheet.absoluteFillObject} coverUri={activeTrack?.coverUri ?? APP_LOGO_URI} isPlaying={Boolean(status?.playing)} animationEnabled={isExpanded && appState === "active"} /><View style={styles.playerColumn}><View style={[styles.playerTopBar, isLandscape && styles.playerTopBarLandscape]}>
        </View>
          {activeTrack && <>
            <View style={[styles.playerContentRow, isLandscape && styles.playerContentRowLandscape]}>
            <Animated.View {...coverSwipeResponder.panHandlers} accessibilityRole="button" accessibilityLabel={status?.playing ? "Pausar música" : "Retomar música"} onLayout={(event) => setCoverLayout(event.nativeEvent.layout)} style={[styles.cover, isLandscape && styles.coverLandscape, { width: playerCoverSize, height: playerCoverSize, aspectRatio: 1, marginTop: playerCoverTopMargin, zIndex: showLyrics || playerListMode ? 1 : 5, transform: [{ translateX: coverTranslateX }, { translateY: coverTranslateY }, { scale: coverScale }, { scale: lyricsCoverScale }, { scale: trackSwitchProgress }] }]}><Image source={activeCover} style={styles.coverImage} resizeMode="cover" resizeMethod="scale" fadeDuration={0} /></Animated.View>
            <View style={[styles.playerDetailsColumn, isLandscape && styles.playerDetailsColumnLandscape]}>
            <Animated.View pointerEvents={showLyrics || playerListMode ? "none" : "auto"} style={{ opacity: primaryPlayerOpacity, display: showLyrics || playerListMode ? "none" : "flex" }}>
              <View style={[styles.playerMetaRow, isLandscape && styles.playerMetaRowLandscape, { marginTop: isLandscape ? 0 : playerCoverSize + playerCoverTopMargin + 34 }]}><View style={styles.playerMeta}><View style={styles.playerTitleLine}><Text numberOfLines={1} style={styles.playerTitle}>{activeTrack.title}</Text></View><Text numberOfLines={1} style={styles.playerArtist}>{activeTrack.artist}</Text></View><View style={styles.playerMetaActions}><Pressable onPress={() => toggleFavorite(activeTrack)} hitSlop={8} accessibilityRole="button" accessibilityLabel={favoriteTrackIds.includes(activeTrack.id) ? "Remover dos favoritos" : "Adicionar aos favoritos"} style={({ pressed }) => [styles.playerMetaAction, playerMetaGlassButton, pressed && { opacity: 0.72 }]}><MaterialIcons name={favoriteTrackIds.includes(activeTrack.id) ? "star" : "star-border"} size={28} color="#fff" /></Pressable><Pressable onPress={() => setActionTrack(activeTrack)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Mais opções da faixa" style={({ pressed }) => [styles.playerMetaAction, playerMetaGlassButton, pressed && { opacity: 0.72 }]}><MaterialIcons name="more-vert" size={28} color="#fff" /></Pressable></View></View>
            </Animated.View>
              {!showLyrics && !playerListMode && <View style={[styles.progressArea, isLandscape && styles.progressAreaLandscape]}><View style={styles.progressToolbar}><View {...seekResponder.panHandlers} style={styles.progressTrackWrap}><View onLayout={(event) => { progressWidth.current = Math.max(1, event.nativeEvent.layout.width); }} style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progressPercent}%`, backgroundColor: wallpaperTheme.accentText }]} />
  <View pointerEvents="none" style={[styles.progressThumb, seekActive && styles.progressThumbActive, { left: `${progressPercent}%`, backgroundColor: wallpaperTheme.accentText }]} />
  </View></View></View><View style={[styles.timeRow, isLandscape && styles.timeRowLandscape]}><Text style={[styles.timeText, isLandscape && styles.timeTextLandscape, { color: wallpaperTheme.accentText }]}>{formatTime(displayedCurrentTime)}</Text><Text style={[styles.timeText, isLandscape && styles.timeTextLandscape, { color: wallpaperTheme.accentText }]}>{formatTime(progressDuration)}</Text></View></View>}
              {!showLyrics && !playerListMode && <View style={[styles.appleTransportRow, { marginTop: playerTransportSpacing }]} accessibilityLabel="Controles de reprodução">
                <Pressable onPress={() => skipRef.current(-1, false)} style={({ pressed }) => [styles.appleTransportButton, pressed && styles.appleTransportPressed]} accessibilityRole="button" accessibilityLabel="Faixa anterior"><TransportGlyph direction="previous" /></Pressable>
                <Pressable onPress={() => togglePlayRef.current()} style={({ pressed }) => [styles.applePlayButton, pressed && styles.appleTransportPressed]} accessibilityRole="button" accessibilityLabel={status?.playing ? "Pausar música" : "Reproduzir música"}><PlayPauseGlyph playing={Boolean(status?.playing)} /></Pressable>
                <Pressable onPress={() => skipRef.current(1, false)} style={({ pressed }) => [styles.appleTransportButton, pressed && styles.appleTransportPressed]} accessibilityRole="button" accessibilityLabel="Próxima faixa"><TransportGlyph direction="next" /></Pressable>
              </View>}
              {!showLyrics && !playerListMode && <View style={[styles.playerBottomActions, { bottom: playerBottomInset }]} accessibilityLabel="Opções do player">
                <Pressable onPress={() => { setPlayerListMode(null); setShowLyrics(true); }} style={({ pressed }) => [styles.playerBottomAction, pressed && styles.playerBottomActionPressed]} accessibilityRole="button" accessibilityLabel="Abrir letras"><MaterialIcons name="lyrics" size={25} color="#fff" /></Pressable>
                <Pressable onPress={() => { setShowLyrics(false); setPlayerListMode("playlist"); }} style={({ pressed }) => [styles.playerBottomAction, pressed && styles.playerBottomActionPressed]} accessibilityRole="button" accessibilityLabel="Abrir playlist" accessibilityState={{ selected: Boolean(playerListMode) }}><MaterialIcons name="queue-music" size={25} color="#fff" /></Pressable>
              </View>}
              {infoExpanded && !showLyrics && !playerListMode && <View style={styles.playerInfoCard}><Text style={styles.infoEyebrow}>INFORMAÇÕES</Text><Text style={styles.infoTitle}>{activeTrack.title}</Text><Text style={styles.infoArtist}>{activeTrack.artist}</Text></View>}
            </View>
            <Animated.View onLayout={(event) => setLyricsHeaderLayout(event.nativeEvent.layout)} pointerEvents={showLyrics ? "auto" : "none"} style={[{ position: "absolute", left: 0, right: 0 }, { top: insets.top + 4 - 48, height: 42, flexDirection: "row", alignItems: "center", gap: 6, opacity: lyricsPanelOpacity, zIndex: 7 }]}>
              <View style={{ width: 56 }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: "#fff", fontSize: 15, fontWeight: "700" }}>{activeTrack.title}</Text>
                <Text numberOfLines={1} style={{ color: "rgba(255,255,255,0.56)", fontSize: 14, marginTop: 2 }}>{activeTrack.artist}</Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Pressable onPress={() => toggleFavorite(activeTrack)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Favoritar faixa" style={{ width: 30, height: 30, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.11)" }}><MaterialIcons name={favoriteTrackIds.includes(activeTrack.id) ? "star" : "star-border"} size={19} color="#fff" /></Pressable>
                <Pressable onPress={() => setActionTrack(activeTrack)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Mais opções da faixa" style={{ width: 30, height: 30, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.11)" }}><MaterialIcons name="more-vert" size={19} color="#fff" /></Pressable>
                <Pressable onPress={() => setShowLyrics(false)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Voltar para o player" style={{ width: 30, height: 30, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.11)" }}><MaterialIcons name="keyboard-arrow-down" size={21} color="#fff" /></Pressable>
              </View>
            </Animated.View>
            </View>
            <Animated.View pointerEvents={playerListMode ? "auto" : "none"} style={[StyleSheet.absoluteFillObject, { top: lyricsPanelTop, bottom: lyricsPanelBottom, overflow: "hidden", zIndex: 3, opacity: playerListReveal, transform: [{ translateY: playerListReveal.interpolate({ inputRange: [0, 1], outputRange: [windowHeight * 0.18, 0] }) }] }]}>
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.playerMusicPanel}>
                <Text style={styles.playerPanelEyebrow}>{playerListMode === "playlist" ? "PLAYLIST" : "MÚSICAS"}</Text>
                <View onLayout={(event) => setPlayerListHeaderLayout(event.nativeEvent.layout)} style={styles.playerPanelHeader}><View><Text style={styles.playerPanelTitle}>{playerListMode === "playlist" ? (selectedFolder?.title ?? "Pasta atual") : "Todas as músicas"}</Text></View><Pressable onPress={() => setPlayerListMode(null)} style={styles.playerPanelClose} accessibilityRole="button" accessibilityLabel="Voltar para o player"><MaterialIcons name="keyboard-arrow-down" size={26} color="#fff" /></Pressable></View>
                {(playerListMode === "playlist" ? (selectedFolder?.tracks ?? tracks) : visibleTracks).map((track) => <Pressable key={track.id} onPress={() => { void playTrack(track, { openPlayer: false, autoPlay: true }); }} style={({ pressed }) => [styles.playerMusicRow, pressed && styles.playerMusicRowPressed]} accessibilityRole="button" accessibilityLabel={`Tocar ${track.title}`}>
                  {track.coverUri ? <Image source={{ uri: track.coverUri }} style={styles.playerMusicThumb} resizeMode="cover" /> : <View style={styles.playerMusicThumbFallback}><MaterialIcons name="music-note" size={18} color="#fff" /></View>}
                  <View style={styles.playerMusicInfo}><Text numberOfLines={1} style={styles.playerMusicTitle}>{track.title}</Text><Text numberOfLines={1} style={styles.playerMusicArtist}>{track.artist}</Text></View>
                  {track.id === activeTrack.id && <MaterialIcons name="equalizer" size={18} color={wallpaperTheme.accentText} />}
                </Pressable>)}
              </ScrollView>
            </Animated.View>
            <Animated.View pointerEvents={showLyrics ? "auto" : "none"} style={[StyleSheet.absoluteFillObject, { top: lyricsPanelTop, bottom: lyricsPanelBottom, overflow: "hidden", zIndex: 2 }, { opacity: lyricsPanelOpacity }]}>
              <PlayerLyrics
                result={lyrics}
                loading={lyricsLoading}
                error={lyricsError ?? undefined}
                onRetry={() => setLyricsReloadAttempt((attempt) => attempt + 1)}
                currentTime={displayedCurrentTime}
                accentColor={wallpaperTheme.accentText}
                compact
                onSeek={(time) => audioPlayer.seekTo(time)}
              />
            </Animated.View>
          </>}
          </View>
        </ReanimatedAnimated.View></View>
      </Modal>
      <Modal visible={actionTrack !== null} transparent animationType="slide" onRequestClose={() => { setActionTrack(null); }}>
        <Pressable style={styles.actionSheetOverlay} onPress={() => { setActionTrack(null); }}>
          <Pressable style={styles.actionSheetTouchTarget} onPress={(event) => event.stopPropagation()}>
            <Animated.View style={[styles.trackActionSheet, { opacity: actionSheetEntrance, transform: [{ translateY: actionSheetOffset }, { scale: actionSheetEntrance.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }], paddingBottom: Math.max(insets.bottom + 18, 32), backgroundColor: "#000", borderColor: "#161616", overflow: "hidden" }]}>
            <View {...actionSheetResponder.panHandlers} style={styles.actionSheetHandleTouchTarget} accessibilityLabel="Arrastar para fechar">
              <View style={[styles.actionSheetHandle, { backgroundColor: "rgba(0,0,0,0.72)" }]} />
            </View>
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
                style={({ pressed }) => [styles.actionSheetAction, { backgroundColor: "#111", borderColor: wallpaperTheme.accentBorder }, pressed && { opacity: 0.72 }]}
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
              <Pressable
                onPress={() => actionTrack && toggleFavorite(actionTrack)}
                style={({ pressed }) => [styles.actionSheetAction, { backgroundColor: "#111", borderColor: wallpaperTheme.accentBorder }, pressed && { opacity: 0.72 }]}
                accessibilityRole="button"
                accessibilityLabel={actionTrack && favoriteTrackIds.includes(actionTrack.id) ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                accessibilityState={{ selected: actionTrack ? favoriteTrackIds.includes(actionTrack.id) : false }}
              >
                <MaterialIcons name={actionTrack && favoriteTrackIds.includes(actionTrack.id) ? "star" : "star-border"} size={24} color={wallpaperTheme.accentText} />
                <Text style={[styles.actionSheetDeleteText, { color: wallpaperTheme.accentText }]}>{actionTrack && favoriteTrackIds.includes(actionTrack.id) ? "Salva" : "Favoritar"}</Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => setInfoExpanded((expanded) => !expanded)}
              style={({ pressed }) => [styles.actionSheetInfoButton, { backgroundColor: "#111", borderColor: wallpaperTheme.accentBorder }, infoExpanded && { backgroundColor: wallpaperTheme.accent }, pressed && { opacity: 0.72 }]}
              accessibilityRole="button"
              accessibilityLabel="Ver informações da faixa"
              accessibilityState={{ expanded: infoExpanded }}
            >
              <MaterialIcons name={infoExpanded ? "expand-less" : "info-outline"} size={22} color={wallpaperTheme.accentText} />
              <Text style={[styles.actionSheetDeleteText, { color: wallpaperTheme.accentText }]}>Informações</Text>
            </Pressable>
            {infoExpanded && actionTrack && (
              <View style={[styles.metadataPanel, { borderColor: wallpaperTheme.accentBorder, backgroundColor: "#111" }]}>
                <MetadataRow label="Título" value={actionTrack.title} />
                <MetadataRow label="Artista" value={actionTrack.artist} />
                <MetadataRow label="Álbum" value={actionTrack.album || "Não informado"} />
                <MetadataRow label="Duração" value={actionTrack.duration ? formatTime(actionTrack.duration) : "Não informado"} />
                <MetadataRow label="Bitrate" value={formatBitrateK(actionTrack.bitrateMbps) || "Não informado"} />
                <MetadataRow label="Origem" value="Armazenamento local" />
              </View>
            )}
            {speedOptionsOpen && (
              <View style={[styles.speedOptions, { borderColor: wallpaperTheme.accentBorder, backgroundColor: "#111" }]}>
                <SpeedSlider
                  value={playbackSpeed}
                  onChange={applyPlaybackSpeed}
                  accentBorder={wallpaperTheme.accentBorder}
                />
              </View>
            )}
            </Animated.View>
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  coverTouchTarget: { alignSelf: "center" },
  landscapeTopTitle: { flex: 1, marginLeft: 12, color: "rgba(255,255,255,0.78)", fontSize: 14, fontWeight: "700" },
  playerContentRow: { flex: 1, minWidth: 0, position: "relative" },
  playerContentRowLandscape: { flex: 1, flexDirection: "row", alignItems: "stretch", justifyContent: "space-between", gap: 24, paddingHorizontal: 20 },
  playerDetailsColumn: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, minWidth: 0 },
  playerDetailsColumnLandscape: { position: "relative", left: 0, right: 0, top: 0, flex: 1, alignSelf: "stretch", minHeight: 0, maxWidth: 520, justifyContent: "center" },
  screen: { flex: 1, backgroundColor: "#000", overflow: "hidden" }, screenLandscape: { width: "100%", marginLeft: 0, marginRight: 0 }, deviceStatusBanner: { position: "absolute", top: 68, right: 18, zIndex: 20, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 16, backgroundColor: "#202020", borderWidth: 1, borderColor: "#383838" }, deviceStatusText: { color: "#fff", fontSize: 12, fontWeight: "700" }, swipeRowContainer: { position: "relative", overflow: "hidden" }, swipeRow: { flexDirection: "row", alignItems: "center", minWidth: 0 }, trackRowMain: { flex: 1, minWidth: 0 }, moreButton: { width: 48, minHeight: 76, alignItems: "center", justifyContent: "center" }, deleteButton: { minHeight: 44, marginRight: 14, paddingHorizontal: 12, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: "#7d2525" }, deleteButtonText: { color: "#fff", fontSize: 13, fontWeight: "700" }, deleteReveal: { position: "absolute", left: 0, top: 0, bottom: 0, width: 150, alignItems: "flex-end", justifyContent: "center", paddingRight: 22, backgroundColor: "#3a1717" }, header: { width: "100%", minWidth: 0, height: 76, paddingHorizontal: 22, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },   headerActions: { flexDirection: "row", alignItems: "center", gap: 8 }, searchButton: { width: 42, height: 42, borderRadius: 13, borderWidth: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#151515" }, settingsButton: { width: 42, height: 42, borderRadius: 0, borderWidth: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#151515" }, searchBox: { flexGrow: 0, flexShrink: 1, width: 190, maxWidth: "100%", height: 42, paddingHorizontal: 10, borderRadius: 13, borderWidth: 1, backgroundColor: "#151515", flexDirection: "row", alignItems: "center", gap: 7, overflow: "hidden" }, settingsPanel: { marginTop: 10, marginBottom: 4, borderRadius: 14, backgroundColor: "#111", borderWidth: 1, borderColor: "#222", overflow: "hidden" }, settingsRow: { minHeight: 48, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, settingsRowLabel: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }, settingsText: { color: "#ddd", fontSize: 14 }, wallpaperOptions: { paddingHorizontal: 8, paddingBottom: 8 }, wallpaperOption: { minHeight: 48, paddingHorizontal: 8, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 10 }, wallpaperOptionActive: { backgroundColor: "#1d1d1d" }, wallpaperPreview: { width: 30, height: 30, borderRadius: 8, borderWidth: 1, borderColor: "#333" }, wallpaperPreviewAmbient: { backgroundColor: "#251919" }, wallpaperPreviewBlack: { backgroundColor: "#000" }, searchInput: { flex: 1, minWidth: 0, height: 42, color: "#fff", backgroundColor: "transparent", borderWidth: 0, paddingHorizontal: 0, paddingVertical: 0, fontSize: 15, lineHeight: 21, textAlign: "left", textAlignVertical: "center", includeFontPadding: false }, brand: { flexDirection: "row", alignItems: "center", gap: 10 }, brandName: { color: "#fff", fontSize: 22, fontWeight: "700", letterSpacing: -0.5 },   tabHeading: { flexDirection: "row", gap: 24, paddingHorizontal: 22, paddingBottom: 16 }, heading: { color: "#555", fontSize: 16, fontWeight: "700" }, headingActive: { color: "#fff" }, list: { paddingBottom: 24 }, loader: { marginTop: 80 }, trackRow: { minHeight: 76, paddingHorizontal: 22, paddingVertical: 12, flexDirection: "row", alignItems: "center", borderBottomColor: "#101010", borderBottomWidth: 1, gap: 15 }, trackThumb: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#151515", alignItems: "center", justifyContent: "center", overflow: "hidden" }, trackThumbImage: { width: "100%", height: "100%" }, trackInfo: { flex: 1, minWidth: 0 }, artistLabel: { width: "100%", minWidth: 0, flexShrink: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, artistText: { flex: 1, minWidth: 0 }, artistBitrate: { marginLeft: 8, fontSize: 11, fontWeight: "700", letterSpacing: 0.2 }, trackTitle: { color: "#f5f5f5", fontSize: 15, fontWeight: "700" }, trackArtist: { color: "#777", fontSize: 13, marginTop: 4 }, empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 24 }, emptyTitle: { color: "rgba(255,255,255,0.68)", fontSize: 15, fontWeight: "600" }, emptyRefresh: { flexGrow: 1, minHeight: 420 }, emptyHint: { color: "#555", fontSize: 12, marginTop: 8 }, emptyText: { color: "#777", marginTop: 18, fontSize: 14 }, bottomBar: { position: "absolute", bottom: 0, left: 0, right: 0, height: 82, paddingBottom: 12, backgroundColor: "#000", borderTopColor: "#111", borderTopWidth: 1, flexDirection: "row", justifyContent: "space-around", alignItems: "center" }, bottomItem: { alignItems: "center", gap: 3, minWidth: 110 }, bottomText: { color: "#666", fontSize: 12 }, bottomTextActive: { color: "#fff" },   playerScreen: { flex: 1, backgroundColor: "#000", paddingTop: 0, paddingHorizontal: 20, overflow: "hidden" }, playerScreenLandscape: { flexDirection: "row", paddingTop: 8, paddingBottom: 8, paddingHorizontal: 0 }, playerModalRoot: { flex: 1, backgroundColor: "rgba(0,0,0,0.001)" }, playerColumn: { flex: 1, minWidth: 0 }, playerColumnLandscape: { flex: 1, width: "100%", maxWidth: 980, minHeight: 0, alignSelf: "center", paddingHorizontal: 16 }, landscapeRail: { flex: 1, flexBasis: 0, minWidth: 0, borderLeftWidth: 1, borderLeftColor: "#171717", paddingLeft: 28, paddingRight: 12, paddingTop: 8, paddingBottom: 0 }, landscapeInfoPanel: { flex: 1, justifyContent: "center" }, landscapeTrackRow: { paddingHorizontal: 8 }, playerTopBar: { height: 48, flexDirection: "row", alignItems: "center", justifyContent: "flex-start" }, playerHandleButton: { width: 64, height: 48, marginLeft: 8, alignItems: "flex-start", justifyContent: "center" }, playerHandle: { gap: 5, paddingLeft: 4 }, playerHandleBarSmall: { width: 13, height: 4, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.82)" }, playerHandleBarLarge: { width: 30, height: 4, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.82)" }, playerStatus: { flexDirection: "row", alignItems: "center", gap: 10 }, playerBattery: { color: "rgba(255,255,255,0.72)", fontSize: 12, fontWeight: "700" }, playerTopBarLandscape: { height: 48 }, closeButton: { height: 40, width: 40, alignItems: "flex-start", justifyContent: "center" }, closeButtonLandscape: { transform: [{ translateY: 0 }] }, infoButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "#111", borderWidth: 1, borderColor: "#2c2c2c" }, infoButtonActive: { backgroundColor: "#242424", borderColor: "#555" }, miniPlayerDock: { position: "absolute", left: 14, right: 14, zIndex: 30, borderRadius: 16, backgroundColor: "#171717", overflow: "hidden", elevation: 9 }, miniPlayerTouch: { minHeight: 70, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 }, miniPlayerCover: { width: 50, height: 50, borderRadius: 11, backgroundColor: "#151515" }, miniPlayerCoverFallback: { width: 50, height: 50, borderRadius: 11, backgroundColor: "#252525", alignItems: "center", justifyContent: "center" }, miniPlayerInfo: { flex: 1, minWidth: 0 }, miniPlayerTitle: { color: "#fff", fontSize: 14, fontWeight: "700" }, miniPlayerArtist: { color: "#888", fontSize: 12, marginTop: 3 }, miniPlayerPlay: { width: 44, height: 44, alignItems: "center", justifyContent: "center" }, appleTransportRow: { marginTop: 158, paddingHorizontal: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 0 }, appleTransportButton: { width: 52, height: 58, alignItems: "center", justifyContent: "center" }, applePlayButton: { width: 52, height: 58, alignItems: "center", justifyContent: "center" }, appleTransportPressed: { opacity: 0.52, transform: [{ scale: 0.92 }] }, cover: { alignSelf: "center", width: 290, height: 290, borderRadius: 20, backgroundColor: "#151515", marginTop: 10, overflow: "hidden" }, coverImage: { width: "100%", height: "100%" }, coverLandscape: { width: 220, height: 220, borderRadius: 22, marginTop: 0 }, playerMetaRow: { marginTop: 34, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }, playerMeta: { flex: 1 }, playerMetaRowLandscape: { marginTop: 0, paddingHorizontal: 0, gap: 10 }, playerTitleLine: { width: "100%", flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 }, playerTitle: { flex: 1, minWidth: 0, color: "#fff", fontSize: 18, fontWeight: "800" }, playerArtist: { color: "#777", fontSize: 15, marginTop: 8 }, playerMetaActions: { flexDirection: "row", alignItems: "center", gap: 12 }, playerMetaAction: { width: 42, height: 42, borderRadius: 21, borderWidth: 0, borderColor: "transparent", alignItems: "center", justifyContent: "center" }, instagramButton: { width: 42, height: 42, alignItems: "center", justifyContent: "center" }, progressArea: { marginTop: 30, paddingHorizontal: 12 }, progressAreaLandscape: { marginTop: 12, paddingHorizontal: 0, width: "100%" }, timeRowLandscape: { marginTop: 5, paddingHorizontal: 2, alignItems: "center" }, timeTextLandscape: { minWidth: 44, fontSize: 12, fontVariant: ["tabular-nums"] }, primaryControlsLandscape: { marginTop: 0, width: "100%", alignSelf: "stretch", gap: 24 }, progressToolbar: { flexDirection: "row", alignItems: "center", gap: 12 }, progressModeButton: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" }, progressTrackWrap: { flex: 1 }, progressTrack: { height: 5, borderRadius: 3, backgroundColor: "#383838", overflow: "hidden" }, progressFill: { height: 5, borderRadius: 3, backgroundColor: "#fff" }, progressThumb: { position: "absolute", top: -2.5, marginLeft: -4, width: 8, height: 8, borderRadius: 4, backgroundColor: "#fff" }, progressThumbActive: { transform: [{ scale: 1.35 }] }, timeRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 }, timeText: { color: "#777", fontSize: 10, fontWeight: "700" }, infoEyebrow: { color: "#666", fontSize: 10, letterSpacing: 1.2, fontWeight: "700" }, infoTitle: { color: "#fff", fontSize: 17, fontWeight: "700", marginTop: 8 }, infoArtist: { color: "#888", fontSize: 14, marginTop: 5 }, infoMetaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 14 }, infoMetaLabel: { color: "#666", fontSize: 12 },   infoMetaValue: { color: "#aaa", fontSize: 12 }, controlsLandscape: { marginTop: 14, paddingHorizontal: 4, paddingBottom: 0, justifyContent: "space-around" }, portraitQueue: { flex: 1, minHeight: 0, marginTop: 12 }, playerBottomActions: { position: "absolute", left: 0, right: 0, marginTop: 0, paddingHorizontal: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 18 }, playerBottomAction: { flex: 1, minWidth: 0, minHeight: 52, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 0, borderWidth: 0, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" }, playerBottomActionPressed: { opacity: 0.58, transform: [{ scale: 0.96 }] }, playerBottomActionText: { color: "rgba(255,255,255,0.84)", fontSize: 11, fontWeight: "700" }, playerMusicPanel: { paddingTop: 22, paddingHorizontal: 18, paddingBottom: 110 }, playerPanelEyebrow: { color: "rgba(255,255,255,0.5)", fontSize: 11, fontWeight: "800", letterSpacing: 1.5 }, playerPanelHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }, playerPanelTitle: { color: "#fff", fontSize: 25, fontWeight: "800", marginTop: 5 }, playerPanelClose: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" }, playerMusicRow: { minHeight: 62, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 14, flexDirection: "row", alignItems: "center", gap: 12 }, playerMusicRowPressed: { backgroundColor: "rgba(255,255,255,0.1)" }, playerMusicThumb: { width: 46, height: 46, borderRadius: 9, backgroundColor: "#1a1a1a" }, playerMusicThumbFallback: { width: 46, height: 46, borderRadius: 9, backgroundColor: "#262626", alignItems: "center", justifyContent: "center" }, playerMusicInfo: { flex: 1, minWidth: 0 }, playerMusicTitle: { color: "#fff", fontSize: 14, fontWeight: "700" }, playerMusicArtist: { color: "rgba(255,255,255,0.5)", fontSize: 12, marginTop: 3 }, playerInfoCard: { marginTop: 14, padding: 16, borderRadius: 16, backgroundColor: "rgba(0,0,0,0.2)" }, playerQueue: { marginTop: 20, paddingBottom: 24 }, playerQueueRail: { gap: 10, paddingHorizontal: 2 }, playerQueueCard: { width: 112, minHeight: 150, padding: 8, borderRadius: 14, borderWidth: 1, borderColor: "transparent", backgroundColor: "rgba(0,0,0,0.16)" }, playerQueueThumb: { width: 94, height: 94, borderRadius: 10, overflow: "hidden", backgroundColor: "#171717", alignItems: "center", justifyContent: "center", marginBottom: 7 }, playerQueueImage: { width: "100%", height: "100%" }, playerQueueTrackTitle: { color: "#fff", fontSize: 12, fontWeight: "700" }, playerQueueArtist: { color: "#777", fontSize: 10, marginTop: 2 }, primaryControls: { marginTop: 34, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 42 }, secondaryControls: { marginTop: 16, paddingHorizontal: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, playButton: { width: 60, height: 60, borderRadius: 30, borderWidth: 0, borderColor: "transparent", alignItems: "center", justifyContent: "center" }, oldTransportButton: { width: 68, height: 68, alignItems: "center", justifyContent: "center" }, playButtonLandscape: { width: 58, height: 58 }, skipButton: { width: 60, height: 60, borderRadius: 30, borderWidth: 0, borderColor: "transparent", alignItems: "center", justifyContent: "center" }, skipButtonLandscape: { width: 32, height: 32 }, modeButton: { width: 44, height: 44, borderRadius: 0, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" }, modeButtonLandscape: { width: 40, height: 40, borderRadius: 0 },   modeButtonActive: { borderRadius: 22, backgroundColor: "transparent" }, repeatButton: { width: 44, height: 44, borderRadius: 0 }, repeatButtonLandscape: { width: 40, height: 40, borderRadius: 0 }, repeatIcon: { width: 30, height: 30, alignItems: "center", justifyContent: "center" }, repeatOneBadge: { position: "absolute", right: 2, bottom: 1, fontSize: 10, lineHeight: 11, fontWeight: "800" },   queue: { marginTop: 18 }, actionSheetOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "transparent" },   actionSheetActions: { flexDirection: "row", gap: 10 }, actionSheetInfoButton: { minHeight: 52, marginTop: 10, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }, metadataPanel: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1, gap: 2 }, metadataRow: { minHeight: 32, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }, metadataLabel: { flexShrink: 0, color: "rgba(255,255,255,0.48)", fontSize: 12 }, metadataValue: { flex: 1, color: "rgba(255,255,255,0.86)", fontSize: 12, textAlign: "right" }, actionSheetAction: { flex: 1, minHeight: 52, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#151515" }, speedOptions: { marginTop: 10, padding: 0, borderRadius: 22, borderWidth: 0, overflow: "hidden" }, speedSliderContainer: { gap: 0, paddingHorizontal: 0 }, speedSliderLabels: { display: "none" }, speedSliderLabel: { fontSize: 12, fontWeight: "700" }, speedSliderValue: { fontSize: 16, fontWeight: "800" }, speedSliderTrack: { height: 58, marginHorizontal: 2, borderRadius: 22, position: "relative", justifyContent: "center", overflow: "hidden" }, speedSliderFill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 22, zIndex: 1 }, trackActionSheet: { width: "100%", alignSelf: "stretch", paddingTop: 10, paddingHorizontal: 20, borderRadius: 0, backgroundColor: "#000", borderWidth: 0, overflow: "hidden" }, actionSheetHandle: { alignSelf: "center", width: 42, height: 4, borderRadius: 2, marginBottom: 20, backgroundColor: "#666" }, actionSheetTrack: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 20 }, actionSheetCover: { width: 48, height: 48, borderRadius: 12, borderWidth: 1, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#252525" }, actionSheetCoverImage: { width: "100%", height: "100%" }, actionSheetTrackInfo: { flex: 1, minWidth: 0 }, actionSheetTitle: { color: "#fff", fontSize: 16, fontWeight: "700" }, actionSheetArtist: { color: "#888", fontSize: 13, marginTop: 5 }, actionSheetShare: { width: 44, height: 44, borderRadius: 22, borderWidth: 0, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" }, actionSheetDelete: { minHeight: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#151515" }, actionSheetDeleteText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  queueRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomColor: "#111", borderBottomWidth: 1 }, queueThumb: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#151515", alignItems: "center", justifyContent: "center", overflow: "hidden" }, queueThumbImage: { width: "100%", height: "100%" }, actionSheetTouchTarget: { width: "100%", alignItems: "stretch" }, actionSheetHandleTouchTarget: { minHeight: 34, alignItems: "center", justifyContent: "center" }, libraryScroll: { paddingTop: 18, paddingBottom: 150 }, libraryEyebrow: { color: "rgba(255,255,255,0.52)", fontSize: 11, fontWeight: "800", letterSpacing: 1.6, paddingHorizontal: 22 }, libraryTitle: { color: "#fff", fontSize: 30, fontWeight: "800", letterSpacing: -0.8, paddingHorizontal: 22, marginTop: 7 }, librarySubtitle: { color: "rgba(255,255,255,0.56)", fontSize: 14, paddingHorizontal: 22, marginTop: 6 }, folderRail: { gap: 14, paddingHorizontal: 22, paddingTop: 20, paddingBottom: 28 }, folderCard: { width: 154, padding: 10, borderRadius: 20, borderWidth: 1, backgroundColor: "rgba(255,255,255,0.07)" }, folderCover: { width: 134, height: 134, borderRadius: 14, alignItems: "center", justifyContent: "center", overflow: "hidden" }, folderCoverImage: { width: "100%", height: "100%" }, folderBadge: { position: "absolute", right: 7, bottom: 7, width: 27, height: 27, borderRadius: 14, backgroundColor: "rgba(0,0,0,0.52)", alignItems: "center", justifyContent: "center" }, folderTitle: { color: "#fff", fontSize: 15, fontWeight: "800", marginTop: 10 }, folderSubtitle: { color: "rgba(255,255,255,0.54)", fontSize: 12, marginTop: 4 }, librarySectionTitle: { color: "#fff", fontSize: 19, fontWeight: "800", paddingHorizontal: 22, marginTop: 2 }, libraryGroupTitle: { color: "#fff", fontSize: 18, fontWeight: "800", paddingHorizontal: 22, marginTop: 18 }, folderScreen: { flex: 1, backgroundColor: "#000" }, folderHeader: { minHeight: 68, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.1)" }, folderHeaderTitle: { flex: 1 }, folderScreenTitle: { color: "#fff", fontSize: 20, fontWeight: "800" }, folderScreenSubtitle: { color: "rgba(255,255,255,0.54)", fontSize: 12, marginTop: 3 }, folderTrackList: { paddingBottom: 120 }, coverSquare: { borderRadius: 24, width: 300, height: 300, marginTop: 54 },
});
