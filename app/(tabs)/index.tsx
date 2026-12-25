import { MaterialIcons } from "@expo/vector-icons";
import * as MediaLibrary from "expo-media-library";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { Asset } from "expo-asset";
import Constants from "expo-constants";
import * as NavigationBar from "expo-navigation-bar";
import { showRewardedWallpaperAd } from "@/lib/rewarded-wallpaper-ad";
import { getSixMedia3Player, isIgnoringBatteryOptimizations, requestIgnoreBatteryOptimizations, useMedia3Status } from "@/lib/media3-player";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ComponentProps } from "react";
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Alert,
  AppState,
  Easing,
  RefreshControl,
  Image,
  Modal,
  Platform,
  PixelRatio,
  Pressable,
  PanResponder,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  NativeModules,
  Linking,
  BackHandler,
  useWindowDimensions,
} from "react-native";
import ReanimatedAnimated, {
  Easing as ReanimatedEasing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { ScreenContainer } from "@/components/screen-container";
import { AppWallpaperLayer } from "@/components/app-wallpaper-layer";
import { SpicyDynamicBackground } from "@/components/spicy-dynamic-background";
import { ActiveLyricsPanel } from "@/components/player-lyrics";
import { FolderSelectionSheet } from "@/components/folder-selection-sheet";
import { PlayerSettingsPopover, LegalDocumentModal } from "@/components/player-settings";
import { MarqueeTitle } from "@/components/marquee-title";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient as SvgLinearGradient, Path, Rect, Stop } from "react-native-svg";
import { getWallpaperTheme } from "@/lib/wallpaper-theme";
import { APP_WALLPAPER_STORAGE_KEY, getWallpaperMediaType, parseStoredAppWallpaper, type AppWallpaper } from "@/lib/app-wallpaper";
import { getCoverSwipeAction, isHorizontalCoverSwipe, isVerticalCoverSwipe } from "@/lib/cover-swipe-action";
import { formatPlaybackSpeed, normalizePlaybackSpeed, playbackSpeedFromOffset, playbackSpeedProgress } from "@/lib/playback-speed";
import { applyPlaybackRateWithPitchShift } from "@/lib/playback-rate";
import { loadLyricsForTrack, type LyricsResult } from "@/lib/lyrics";
import { ensureNativePlaybackStarted } from "@/lib/audio-autoplay";
import { waitForReplacedSource } from "@/lib/player-transition";
import { getNextQueueIndex } from "@/lib/playback-controls";
import { cyclePlaybackMode, getPlaybackModeLabel } from "@/lib/playback-modes";
import { isAudioCacheForUri } from "@/lib/audio-metadata";
import { computeDesktopPlayerLayout, computePlayerLayout, getResponsiveFolderCardWidth, getResponsiveLayoutScale, MINI_PLAYER_COVER_RADIUS, PLAYER_COVER_RADIUS, PLAYER_DRAG_HANDLE_WIDTH, resolvePlayerFrame, resolveUiScale } from "@/lib/player-layout";
import { createTrashedEntry, parseStoredTrash, type TrashedEntry } from "@/lib/trash";
import { deleteMediaLibraryAssets } from "@/lib/media-library-deletion";
import { parseTrackMetadata } from "@/lib/track-metadata";
import { filterTracksByQuery } from "@/lib/track-search";


const DpiScaleContext = createContext(1);

function DpiScaledText({ style, ...props }: ComponentProps<typeof Text>) {
  const scale = useContext(DpiScaleContext);
  const baseStyle = StyleSheet.flatten(style);
  if (scale === 1 || !baseStyle) return <Text style={style} {...props} />;
  const scaledStyle = { ...baseStyle };
  if (typeof baseStyle.fontSize === "number") scaledStyle.fontSize = baseStyle.fontSize * scale;
  if (typeof baseStyle.lineHeight === "number") scaledStyle.lineHeight = baseStyle.lineHeight * scale;
  if (typeof baseStyle.letterSpacing === "number") scaledStyle.letterSpacing = baseStyle.letterSpacing * scale;
  return <Text style={scaledStyle} {...props} />;
}

function DpiScaledIcon({ size = 24, ...props }: ComponentProps<typeof MaterialIcons>) {
  const scale = useContext(DpiScaleContext);
  return <MaterialIcons {...props} size={size * scale} />;
}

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

type MetadataCacheEntry = {
  uri: string;
  title: string;
  artist: string;
  album?: string;
  coverUri?: string;
  dominantColor?: string;
  coverColors?: string[];
  bitrateMbps?: number;
};

const METADATA_CACHE_KEY = "one.metadataCache.v3";
let metadataCacheWriteQueue: Promise<void> = Promise.resolve();

function mergeMetadataCacheEntry(previous: MetadataCacheEntry | undefined, next: MetadataCacheEntry): MetadataCacheEntry {
  return {
    ...previous,
    ...next,
    coverUri: next.coverUri ?? previous?.coverUri,
    dominantColor: next.dominantColor ?? previous?.dominantColor,
    coverColors: next.coverColors ?? previous?.coverColors,
    bitrateMbps: next.bitrateMbps ?? previous?.bitrateMbps,
  };
}

function persistMetadataCacheEntry(id: string, entry: MetadataCacheEntry) {
  metadataCacheWriteQueue = metadataCacheWriteQueue.catch(() => undefined).then(async () => {
    const stored = await AsyncStorage.getItem(METADATA_CACHE_KEY).catch(() => null);
    const cache = parseStoredRecord<Record<string, MetadataCacheEntry>>(stored);
    cache[id] = mergeMetadataCacheEntry(cache[id], entry);
    await AsyncStorage.setItem(METADATA_CACHE_KEY, JSON.stringify(cache));
  });
  return metadataCacheWriteQueue;
}

function persistMetadataCacheRecord(record: Record<string, MetadataCacheEntry>) {
  metadataCacheWriteQueue = metadataCacheWriteQueue.catch(() => undefined).then(async () => {
    const stored = await AsyncStorage.getItem(METADATA_CACHE_KEY).catch(() => null);
    const cache = parseStoredRecord<Record<string, MetadataCacheEntry>>(stored);
    Object.entries(record).forEach(([id, entry]) => {
      cache[id] = mergeMetadataCacheEntry(cache[id], entry);
    });
    await AsyncStorage.setItem(METADATA_CACHE_KEY, JSON.stringify(cache));
  });
  return metadataCacheWriteQueue;
}

const BACKGROUND_PLAYBACK_PROMPT_KEY = "six.backgroundPlaybackPrompt.v2";

/**
 * Abre o diálogo do Android "Permitir execução contínua do app em segundo
 * plano?" diretamente. Não existe mais uma tela do app antes dele: o usuário
 * vê o diálogo do sistema na primeira execução e decide ali mesmo.
 *
 * Sem essa isenção o Android pode matar o serviço de mídia quando a tela apaga.
 */
async function openBackgroundPlaybackSettings() {
  if (Platform.OS !== "android") return;
  try {
    if (await isIgnoringBatteryOptimizations()) return;
  } catch {
    // Segue para o diálogo do Android quando a consulta opcional não responder.
  }
  try {
    // O módulo nativo envia o Intent com o pacote como URI package:, que é a
    // única forma de o Android mostrar o diálogo nativo em vez de abrir a tela
    // de configurações.
    await requestIgnoreBatteryOptimizations();
  } catch {
    // O pedido é opcional: se o fabricante não suportar a tela nativa, não
    // redirecionamos o usuário para Configurações manualmente.
  }
}

function debugMediaControl(message: string) {
  if (__DEV__) console.debug(`[MediaControl] ${message}`);
}

function ArtistLabel({ artist, bitrateMbps, style }: { artist: string; bitrateMbps?: number; style: object }) {
  const formattedBitrate = formatBitrateK(bitrateMbps);
  return (
    <View style={styles.artistLabel}>
      <DpiScaledText numberOfLines={1} style={[style, styles.artistText]}>{artist}</DpiScaledText>
      {formattedBitrate ? <DpiScaledText style={[styles.artistBitrate, { color: "rgba(255,255,255,0.3)" }]}>{formattedBitrate}</DpiScaledText> : null}
    </View>
  );
}

function MetadataRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metadataRow}>
      <DpiScaledText style={styles.metadataLabel}>{label}</DpiScaledText>
      <DpiScaledText numberOfLines={2} style={styles.metadataValue}>{value}</DpiScaledText>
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

function VolumeSlider({ value, onChange }: { value: number; onChange: (volume: number) => void }) {
  const widthRef = useRef(0);
  const trackLeftRef = useRef(0);
  const trackRef = useRef<View | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const safeValue = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));

  const updateFromPageX = (pageX: number) => {
    const width = widthRef.current;
    if (width <= 0) return;
    onChangeRef.current(Math.max(0, Math.min(1, (pageX - trackLeftRef.current) / width)));
  };
  const measureTrack = () => {
    trackRef.current?.measureInWindow((x, _y, width) => {
      trackLeftRef.current = x;
      widthRef.current = width;
    });
  };
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      measureTrack();
      updateFromPageX(event.nativeEvent.pageX);
    },
    onPanResponderMove: (_, gesture) => updateFromPageX(gesture.moveX),
    onPanResponderRelease: () => undefined,
    onPanResponderTerminate: () => undefined,
  }), []);

  return (
    <View style={styles.volumeSliderRow} accessibilityRole="adjustable" accessibilityLabel="Volume da música" accessibilityValue={{ min: 0, max: 100, now: Math.round(safeValue * 100) }}>
      <DpiScaledIcon name={safeValue <= 0.01 ? "volume-off" : "volume-down"} size={19} color="rgba(255,255,255,0.8)" />
      <View
        ref={trackRef}
        onLayout={(event) => {
          widthRef.current = event.nativeEvent.layout.width;
          measureTrack();
        }}
        style={styles.volumeTrackHitTarget}
        {...responder.panHandlers}
      >
        <View style={styles.volumeTrack}>
          {/* A trilha inteira é a parte escura; o preenchimento claro cobre só a
              fração arrastada. Antes a largura era calculada em px e usada como
              porcentagem, então o volume parecia sempre cheio. */}
          <View style={[styles.volumeFill, { width: `${safeValue * 100}%` }]} />
          <View pointerEvents="none" style={[styles.volumeThumb, { left: `${safeValue * 100}%` }]} />
        </View>
      </View>
      <DpiScaledIcon name="volume-up" size={19} color="rgba(255,255,255,0.8)" />
    </View>
  );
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

async function readEmbeddedAudioMetadata(uri?: string, includeArtwork = true): Promise<EmbeddedAudioMetadata | undefined> {
  if (!uri || Platform.OS === "web") return undefined;
  let nativeMetadata: EmbeddedAudioMetadata | undefined;
  if (Platform.OS === "android") {
    try {
      const nativeReader = NativeModules.OneAudioMetadata as {
        getMetadata?: (sourceUri: string) => Promise<EmbeddedAudioMetadata>;
        getBasicMetadata?: (sourceUri: string) => Promise<EmbeddedAudioMetadata>;
      } | undefined;
      const readMetadata = includeArtwork ? nativeReader?.getMetadata : nativeReader?.getBasicMetadata;
      if (readMetadata) {
        nativeMetadata = (await readMetadata(uri)) ?? undefined;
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

function Logo({ size = 42 }: { size?: number }) {
  return <Image source={USER_LOGO} style={{ width: size, height: size, borderRadius: size / 2 }} />;
}

function TrackFolderCard({ folder, accent, cardWidth, onPress, onLongPress }: { folder: TrackFolder; accent: string; cardWidth: number; onPress: () => void; onLongPress?: () => void }) {
  const firstTrack = folder.tracks[0];
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={500} style={({ pressed }) => [styles.folderCard, { width: cardWidth, borderColor: `${accent}66` }, pressed && { opacity: 0.72, transform: [{ scale: 0.97 }] }]} accessibilityRole="button" accessibilityLabel={`Abrir pasta ${folder.title}`}>
      <View style={[styles.folderCover, { width: cardWidth - 20, height: cardWidth - 20, backgroundColor: `${accent}40` }]}>
        {firstTrack?.coverUri ? <Image source={{ uri: firstTrack.coverUri }} style={styles.folderCoverImage} resizeMode="cover" /> : <DpiScaledIcon name={folder.icon} size={Math.min(34, (cardWidth - 20) * 0.26)} color="#fff" />}
        <View style={styles.folderBadge}><DpiScaledIcon name={folder.icon} size={14} color="#fff" /></View>
      </View>
      <DpiScaledText numberOfLines={1} style={styles.folderTitle}>{folder.title}</DpiScaledText>
      <DpiScaledText numberOfLines={1} style={styles.folderSubtitle}>{folder.subtitle}</DpiScaledText>
    </Pressable>
  );
}

function PlayPauseGlyph({ playing, size = 54, color = "#fff" }: { playing: boolean; size?: number; color?: string }) {
  // Both states share the same 54-unit optical box, so the button never jumps
  // when the song toggles. The pause bars are thicker and only softly rounded.
  return <Svg width={size} height={size} viewBox="0 0 54 54" accessibilityElementsHidden>
    {playing ? <><Rect x="13" y="10" width="10.5" height="34" rx="2" fill={color} /><Rect x="30.5" y="10" width="10.5" height="34" rx="2" fill={color} /></> : <Path d="M18 11.2C18 8.9 20.5 7.5 22.4 8.8L44.2 24.1C46 25.4 46 28.6 44.2 29.9L22.4 45.2C20.5 46.5 18 45.1 18 42.8V11.2Z" fill={color} />}
  </Svg>;
}

function QueueGlyph({ color = "#fff", size = 20 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Path d="M4 6h.01M4 12h.01M4 18h.01M9 6h11M9 12h11M9 18h11" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * Botão de letras no estilo Apple Music: só o logo, branco, sobre fundo
 * transparente — um balão de fala com duas linhas de texto dentro.
 */
function LyricsGlyph({ color = "#fff", size = 24 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Path
        d="M6.6 3.6h10.8A3.6 3.6 0 0 1 21 7.2v6.1a3.6 3.6 0 0 1-3.6 3.6h-6.1l-4.6 3.4c-.6.4-1.4 0-1.4-.7v-2.7h-.1A3.6 3.6 0 0 1 3 13.3V7.2a3.6 3.6 0 0 1 3.6-3.6Z"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Path d="M7.9 8.3h8.2M7.9 11.6h5.3" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

function TransportGlyph({ direction, scale = 1 }: { direction: "previous" | "next"; scale?: number }) {
  const previous = direction === "previous";
  return <Svg width={44 * scale} height={34 * scale} viewBox="0 0 56 44" accessibilityElementsHidden>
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
  const { width: windowWidth, height: windowHeight, fontScale } = useWindowDimensions();
  useEffect(() => {
    if (Platform.OS !== "android") return;
    void Promise.all([
      NavigationBar.setVisibilityAsync("visible"),
      NavigationBar.setPositionAsync("absolute"),
      NavigationBar.setBackgroundColorAsync("#00000000"),
      NavigationBar.setButtonStyleAsync("light"),
      NavigationBar.setBehaviorAsync("inset-touch"),
    ]).catch(() => undefined);
  }, []);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [legalDocumentOpen, setLegalDocumentOpen] = useState<"terms" | "privacy" | null>(null);
  const backgroundPromptAnsweredRef = useRef(false);
  const [selectionFolder, setSelectionFolder] = useState<TrackFolder | null>(null);
  const [appWallpaper, setAppWallpaper] = useState<AppWallpaper | null>(null);
  const appWallpaperRef = useRef<AppWallpaper | null>(null);
  appWallpaperRef.current = appWallpaper;
  const wallpaperPickerActiveRef = useRef(false);
  const failedWallpaperUrisRef = useRef(new Set<string>());
  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [pendingMiniTrack, setPendingMiniTrack] = useState<Track | null>(null);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const actionSheetEntrance = useRef(new Animated.Value(1)).current;
  const searchReveal = useRef(new Animated.Value(0)).current;
  // Shared values drive the sheet, the travelling cover and the panel morph on
  // the UI thread. playerDismissOffset: 0 = open, layout height = collapsed.
  const panelProgress = useSharedValue(0);
  const playerDismissOffset = useSharedValue(windowHeight);
  const [isExpanded, setIsExpanded] = useState(false);
  const isExpandedRef = useRef(false);
  const [appState, setAppState] = useState(AppState.currentState);
  // Measured size of the app window (split screen / pop-up view aware).
  const [playerFrame, setPlayerFrame] = useState<{ width: number; height: number } | null>(null);
  const resolvedPlayerFrame = resolvePlayerFrame(playerFrame, { width: windowWidth, height: windowHeight });
  const layoutWidth = resolvedPlayerFrame.width;
  const layoutHeight = resolvedPlayerFrame.height;
  const isLandscape = layoutWidth > layoutHeight;
  useLayoutEffect(() => {
    // If useWindowDimensions reports a rotation before the app root's next
    // onLayout, discard only the previous-orientation measurement before paint.
    // Same-orientation split-screen measurements remain authoritative.
    setPlayerFrame((current) => current && ((current.width > current.height) !== (windowWidth > windowHeight)) ? null : current);
  }, [windowHeight, windowWidth]);
  const layoutScale = getResponsiveLayoutScale(layoutWidth);
  // Uma única escala para texto, ícones, botões e espaçamento. Ela vem da
  // janela medida em dp, então aumentar a DPI do Android encolhe os controles
  // enquanto a capa do player mantém o tamanho físico.
  const dpiScale = Platform.OS === "android" ? resolveUiScale(layoutWidth, layoutHeight, PixelRatio.get()) : layoutScale;
  const playerLayout = useMemo(() => (isLandscape ? computeDesktopPlayerLayout : computePlayerLayout)({
    width: layoutWidth,
    height: layoutHeight,
    insets: { top: insets.top, bottom: insets.bottom, left: insets.left, right: insets.right },
    fontScale,
    dpiScale,
  }), [dpiScale, fontScale, insets.bottom, insets.left, insets.right, insets.top, isLandscape, layoutHeight, layoutWidth]);
  const searchBoxHeight = 42 * layoutScale;
  const folderCardWidth = getResponsiveFolderCardWidth(layoutWidth, insets.left, insets.right);
  const playerLayoutRef = useRef(playerLayout);
  playerLayoutRef.current = playerLayout;
  const playerCoverSize = Math.floor(playerLayout.cover.size);
  const desktopPanelLeft = isLandscape ? playerLayout.panelLeft : playerLayout.contentLeft;
  const desktopPanelRight = playerLayout.contentRight;
  // Na paisagem a coluna do player é uma faixa fixa: capa, título e todos os
  // controles compartilham a mesma borda esquerda e a mesma largura.
  const playerColumnLeft = isLandscape ? playerLayout.playerColumnLeft : playerLayout.contentLeft;
  const playerColumnWidth = isLandscape ? playerLayout.playerColumnWidth : playerLayout.contentWidth;
  const bottomActionRowWidth = Math.min(240, playerLayout.contentWidth);
  const bottomActionRowLeft = playerLayout.contentLeft + (playerLayout.contentWidth - bottomActionRowWidth) / 2;
  const [playMode, setPlayMode] = useState<PlaybackMode>("off");
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [playerDragActive, setPlayerDragActive] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [resumeStateLoaded, setResumeStateLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [speedOptionsOpen, setSpeedOptionsOpen] = useState(false);
  const [infoExpanded, setInfoExpanded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [seekPreviewTime, setSeekPreviewTime] = useState<number | null>(null);
  // Mantém o alvo do seek na UI até o primeiro estado nativo chegar. Assim a
  // barra e as letras mudam juntas, sem voltar por um instante para a linha
  // anterior enquanto o Media3 ainda confirma o seek.
  const [seekCommitTime, setSeekCommitTime] = useState<number | null>(null);
  const [seekActive, setSeekActive] = useState(false);
  const seekPlaybackWasPlaying = useRef(false);
  const [volume, setVolume] = useState(1);
  // Toda faixa excluída vai para a Lixeira e é apagada de verdade após 30 dias.
  const [trash, setTrash] = useState<TrashedEntry<Track>[]>([]);
  const [favoriteTrackIds, setFavoriteTrackIds] = useState<string[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<TrackFolder | null>(null);
  const [actionFolder, setActionFolder] = useState<TrackFolder | null>(null);
  const trashIds = useMemo(() => new Set(trash.map((entry) => entry.track.id)), [trash]);
  const trashRef = useRef<TrashedEntry<Track>[]>(trash);
  trashRef.current = trash;
  const primaryControlsOpacity = useRef(new Animated.Value(1)).current;
  const panelReveal = useRef(new Animated.Value(0)).current;
  const lyricsReveal = useRef(new Animated.Value(0)).current;
  const lyricsControlsOpacity = useRef(new Animated.Value(1)).current;
  const [showLyrics, setShowLyrics] = useState(false);
  const [lyricsControlsVisible, setLyricsControlsVisible] = useState(true);
  const [landscapeControlsVisible, setLandscapeControlsVisible] = useState(true);
  const [coverGestureOverlay, setCoverGestureOverlay] = useState<{ kind: "seek" | "volume"; value: number } | null>(null);
  const landscapeControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const coverGestureStartXRef = useRef(0);
  const coverGestureStartTimeRef = useRef(0);
  const coverGestureStartVolumeRef = useRef(1);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const coverGestureValueRef = useRef(0);
  const coverGestureKindRef = useRef<"seek" | "volume" | null>(null);
  const lyricsControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lyricsControlTouchActiveRef = useRef(false);
  const [playerListMode, setPlayerListMode] = useState<"playlist" | "tracks" | null>(null);
  const playModeRef = useRef<PlaybackMode>("off");
  playModeRef.current = playMode;
  const nativeQueueTracksRef = useRef<Track[]>([]);
  const nativeQueueConfiguredRef = useRef(false);
  const [landscapePanel, setLandscapePanel] = useState<"lyrics" | "playlist">("lyrics");
  const panelMode = !isLandscape && (showLyrics || Boolean(playerListMode));
  const landscapePanelVisible = isLandscape && isExpanded;
  const panelUiVisible = panelMode || landscapePanelVisible;
  const activeListMode = isLandscape ? (landscapePanel === "playlist" ? "playlist" : null) : playerListMode;
  const lyricsPanelSelected = isLandscape ? landscapePanel === "lyrics" : showLyrics;
  const panelModeRef = useRef(false);
  panelModeRef.current = panelUiVisible;
  const touchStartYRef = useRef(0);
  const closePlayerRef = useRef<() => void>(() => undefined);
  const animatePlayerOpenRef = useRef<() => void>(() => undefined);
  // While a new track is being prepared the native status briefly reports
  // "paused". playIntent keeps the requested state on screen instead.
  const [playIntent, setPlayIntent] = useState<boolean | null>(null);
  const playIntentRef = useRef<boolean | null>(null);
  const userPausedOperationRef = useRef(0);
  const updatePlayIntent = useCallback((value: boolean | null) => {
    playIntentRef.current = value;
    setPlayIntent(value);
  }, []);
  const playerListReveal = useRef(new Animated.Value(0)).current;
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [lyricsError, setLyricsError] = useState<string | null>(null);
  const [lyricsReloadAttempt, setLyricsReloadAttempt] = useState(0);
  // O bypass do cache pertence somente à faixa para a qual o usuário pediu
  // "Tentar novamente"; ele não pode transformar toda a playlist em buscas
  // repetidas no LRCLIB.
  const lyricsRetryTrackIdRef = useRef<string | null>(null);
  // O serviço Media3 publica o estado a cada 150 ms; a letra acompanha esse
  // currentTime, nunca um relógio da própria interface.
  const audioPlayer = useMemo(() => getSixMedia3Player(), []);
  const status = useMedia3Status(audioPlayer);
  const applyVolume = useCallback((nextVolume: number) => {
    const normalized = Math.max(0, Math.min(1, nextVolume));
    setVolume(normalized);
    audioPlayer.volume = normalized;
  }, [audioPlayer]);
  useEffect(() => { audioPlayer.volume = volume; }, [audioPlayer, volume]);
  const tracksRef = useRef<Track[]>(tracks);
  const selectedFolderRef = useRef<TrackFolder | null>(selectedFolder);
  const activeTrackColor = activeTrack?.dominantColor
    ?? tracks.find((track) => track.id === activeTrack?.id)?.dominantColor;
  const wallpaperTheme = useMemo(() => getWallpaperTheme(activeTrackColor), [activeTrackColor]);

  isExpandedRef.current = isExpanded;
  const finishPlayerClose = useCallback(() => {
    isExpandedRef.current = false;
    setIsExpanded(false);
    playerDismissOffset.value = playerLayoutRef.current.height;
  }, [playerDismissOffset]);

  const animatePlayerOpen = useCallback(() => {
    cancelAnimation(playerDismissOffset);
    isExpandedRef.current = true;
    setIsExpanded(true);
    setShowLyrics(false);
    setPlayerListMode(null);
    setLandscapePanel("lyrics");
    playerDismissOffset.value = withTiming(0, { duration: 320, easing: ReanimatedEasing.out(ReanimatedEasing.cubic) });
  }, [playerDismissOffset]);
  animatePlayerOpenRef.current = animatePlayerOpen;

  const animatePlayerClose = useCallback(() => {
    cancelAnimation(playerDismissOffset);
    playerDismissOffset.value = withTiming(playerLayoutRef.current.height, { duration: 280, easing: ReanimatedEasing.out(ReanimatedEasing.cubic) }, (finished) => {
      if (finished) runOnJS(finishPlayerClose)();
    });
  }, [finishPlayerClose, playerDismissOffset]);
  closePlayerRef.current = animatePlayerClose;

  const openPlayer = useCallback(() => {
    if (!isExpandedRef.current) {
      cancelAnimation(playerDismissOffset);
      playerDismissOffset.value = playerLayoutRef.current.height;
    }
    animatePlayerOpen();
  }, [animatePlayerOpen, playerDismissOffset]);

  const selectPlayerPanel = useCallback((panel: "lyrics" | "playlist") => {
    if (isLandscape) {
      setLandscapePanel(panel);
      return;
    }
    setShowLyrics((current) => (panel === "lyrics" ? !current : false));
    setPlayerListMode((current) => (panel === "playlist" ? (current === "playlist" ? null : "playlist") : null));
  }, [isLandscape]);

  useLayoutEffect(() => {
    // Keep the collapsed sheet exactly one window below before painting resized
    // bounds, avoiding a one-frame flash of the library during rotation.
    if (!isExpandedRef.current) playerDismissOffset.value = playerLayout.height;
  }, [playerDismissOffset, playerLayout.height]);

  useEffect(() => {
    if (!isExpanded) return undefined;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (showLyrics || playerListMode) {
        setShowLyrics(false);
        setPlayerListMode(null);
        return true;
      }
      closePlayerRef.current();
      return true;
    });
    return () => subscription.remove();
  }, [isExpanded, playerListMode, showLyrics]);

  const playerSheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: playerDismissOffset.value }],
  }));

  // The cover is one object that travels between three slots: the mini player
  // (collapsed), the big artwork (expanded) and the Lyrics/Playlist header.
  const morphHeight = playerLayout.height;
  const morphNormalX = playerLayout.cover.x;
  const morphNormalY = playerLayout.cover.y;
  const morphNormalSize = Math.max(1, playerCoverSize);
  const morphHeaderX = playerLayout.headerCover.x;
  const morphHeaderY = playerLayout.headerCover.y;
  const morphHeaderSize = playerLayout.headerCover.size;
  const morphMiniX = playerLayout.miniCover.x;
  const morphMiniY = playerLayout.miniCover.y;
  const morphMiniSize = playerLayout.miniCover.size;
  const coverMorphAnimatedStyle = useAnimatedStyle(() => {
    const collapse = Math.min(1, Math.max(0, playerDismissOffset.value / Math.max(1, morphHeight)));
    const panel = Math.min(1, Math.max(0, panelProgress.value));
    const expandedX = morphNormalX + (morphHeaderX - morphNormalX) * panel;
    const expandedY = morphNormalY + (morphHeaderY - morphNormalY) * panel;
    const expandedSize = morphNormalSize + (morphHeaderSize - morphNormalSize) * panel;
    const expandedRadius = PLAYER_COVER_RADIUS + (MINI_PLAYER_COVER_RADIUS - PLAYER_COVER_RADIUS) * panel;
    const miniProgress = Math.min(1, Math.max(0, collapse / 0.88));
    const x = expandedX + (morphMiniX - expandedX) * miniProgress;
    const y = expandedY + (morphMiniY - expandedY) * miniProgress;
    const size = expandedSize + (morphMiniSize - expandedSize) * miniProgress;
    const radius = expandedRadius + (MINI_PLAYER_COVER_RADIUS - expandedRadius) * miniProgress;
    // A capa deve conservar o mesmo tamanho; somente o morph entre player,
    // cabeçalho e mini player altera sua geometria.
    const scale = Math.max(0.01, size / morphNormalSize);
    // Keep exactly one visible copy: the mini slot owns the artwork while
    // closed; the travelling cover takes over only after a meaningful rise.
    const miniArtworkVisible = collapse >= 0.88 ? 0 : 1;
    return {
      opacity: miniArtworkVisible,
      borderRadius: radius / scale,
      transform: [
        { translateX: x + size / 2 - (morphNormalX + morphNormalSize / 2) },
        { translateY: y + size / 2 - (morphNormalY + morphNormalSize / 2) },
        { scale },
      ],
    };
  }, [morphHeaderSize, morphHeaderX, morphHeaderY, morphHeight, morphMiniSize, morphMiniX, morphMiniY, morphNormalSize, morphNormalX, morphNormalY]);
  const miniPlayerContentAnimatedStyle = useAnimatedStyle(() => {
    const collapse = playerDismissOffset.value / Math.max(1, morphHeight);
    return { opacity: Math.min(1, Math.max(0, collapse)) };
  }, [morphHeight]);
  const miniPlayerCoverOverlayAnimatedStyle = useAnimatedStyle(() => {
    const collapse = Math.min(1, Math.max(0, playerDismissOffset.value / Math.max(1, morphHeight)));
    return { opacity: collapse >= 0.88 ? 1 : 0 };
  }, [morphHeight]);

  useEffect(() => {
    setSpeedOptionsOpen(false);
    setInfoExpanded(false);
    actionSheetEntrance.setValue(0);
    if (actionTrack) Animated.spring(actionSheetEntrance, { toValue: 1, useNativeDriver: true, speed: 20, bounciness: 5 }).start();
  }, [actionTrack, actionSheetEntrance]);
  useEffect(() => {
    Animated.timing(searchReveal, { toValue: searchOpen ? 1 : 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [searchOpen, searchReveal]);

  const showAudioOutputOptions = useCallback(async () => {
    if (Platform.OS === "android") {
      try {
        await Linking.sendIntent("android.settings.panel.action.MEDIA_OUTPUT");
        return;
      } catch {
        Alert.alert("Transmitir áudio", "O seletor de saída de mídia do Android não está disponível neste dispositivo.");
        return;
      }
    }
    Alert.alert("Transmitir áudio", "A seleção de destinos de transmissão não está disponível nesta plataforma.");
  }, []);

  const showLandscapeControls = useCallback(() => {
    if (landscapeControlsTimerRef.current !== null) clearTimeout(landscapeControlsTimerRef.current);
    landscapeControlsTimerRef.current = null;
    setLandscapeControlsVisible(true);
  }, []);
  const scheduleLandscapeControlsHide = useCallback(() => {
    if (landscapeControlsTimerRef.current !== null) clearTimeout(landscapeControlsTimerRef.current);
    landscapeControlsTimerRef.current = null;
    if (isLandscape && isExpandedRef.current) {
      landscapeControlsTimerRef.current = setTimeout(() => {
        landscapeControlsTimerRef.current = null;
        setLandscapeControlsVisible(false);
      }, 3000);
    }
  }, [isLandscape]);

  useEffect(() => {
    if (isLandscape && isExpanded) {
      showLandscapeControls();
      scheduleLandscapeControlsHide();
    }
    else {
      if (landscapeControlsTimerRef.current !== null) clearTimeout(landscapeControlsTimerRef.current);
      landscapeControlsTimerRef.current = null;
      setLandscapeControlsVisible(true);
      setCoverGestureOverlay(null);
    }
    return () => {
      if (landscapeControlsTimerRef.current !== null) clearTimeout(landscapeControlsTimerRef.current);
    };
  }, [isExpanded, isLandscape, scheduleLandscapeControlsHide, showLandscapeControls]);

  const coverSwipeResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => isExpandedRef.current,
    onMoveShouldSetPanResponder: (_, gesture) => isExpandedRef.current && (isLandscape || isVerticalCoverSwipe(gesture.dx, gesture.dy) || isHorizontalCoverSwipe(gesture.dx, gesture.dy)),
    // A downward drag that starts on the artwork belongs to the sheet.
    onPanResponderTerminationRequest: (_, gesture) => !isLandscape && gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderGrant: (event) => {
      showLandscapeControls();
      coverGestureStartXRef.current = event.nativeEvent.locationX;
      coverGestureStartTimeRef.current = statusRef.current?.currentTime ?? 0;
      coverGestureStartVolumeRef.current = volumeRef.current;
      coverGestureKindRef.current = null;
      coverGestureValueRef.current = 0;
      setCoverGestureOverlay(null);
    },
    onPanResponderMove: (_, gesture) => {
      if (!isLandscape) return;
      const duration = statusRef.current?.duration || activeTrackRef.current?.duration || 0;
      const coverSize = Math.max(1, playerLayoutRef.current.cover.size);
      if (Math.abs(gesture.dy) > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx)) {
        coverGestureKindRef.current = "seek";
        const next = Math.max(0, Math.min(duration, coverGestureStartTimeRef.current - gesture.dy * Math.max(0.1, duration / coverSize)));
        coverGestureValueRef.current = next;
        setCoverGestureOverlay({ kind: "seek", value: next });
        setSeekPreviewTime(next);
      } else if (Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy)) {
        coverGestureKindRef.current = "volume";
        const next = Math.max(0, Math.min(1, coverGestureStartVolumeRef.current + gesture.dx / coverSize));
        coverGestureValueRef.current = next;
        applyVolume(next);
        setCoverGestureOverlay({ kind: "volume", value: next });
      }
      showLandscapeControls();
    },
    onPanResponderRelease: (_, gesture) => {
      scheduleLandscapeControlsHide();
      if (isLandscape) {
        const kind = coverGestureKindRef.current;
        if (kind === "seek") {
          const target = coverGestureValueRef.current;
          setSeekCommitTime(target);
          void audioPlayer.seekTo(target);
          setSeekPreviewTime(null);
          setTimeout(() => setSeekCommitTime(null), 1400);
        } else if (!kind && Math.abs(gesture.dx) < 12 && Math.abs(gesture.dy) < 12) {
          const width = Math.max(1, playerLayoutRef.current.cover.size);
          if (coverGestureStartXRef.current < width / 2) skipRef.current(-1, false);
          else if (coverGestureStartXRef.current > width / 2) skipRef.current(1, false);
          else togglePlayRef.current();
        }
        coverGestureKindRef.current = null;
        setCoverGestureOverlay(null);
        return;
      }
      const action = getCoverSwipeAction(gesture.dx, gesture.dy, gesture.vx, gesture.vy);
      if (action === "show-lyrics") selectPlayerPanel("lyrics");
      else if (action === "show-playlist") selectPlayerPanel("playlist");
      else if (action === "collapse-player") closePlayerRef.current();
      else if (Math.abs(gesture.dx) < 12 && Math.abs(gesture.dy) < 12 && Date.now() >= ignoreCoverTapUntilRef.current) togglePlayRef.current();
    },
    onPanResponderTerminate: () => {
      coverGestureKindRef.current = null;
      setCoverGestureOverlay(null);
      setSeekPreviewTime(null);
    },
  }), [applyVolume, audioPlayer, isLandscape, scheduleLandscapeControlsHide, selectPlayerPanel, showLandscapeControls]);
  const lyricsPlaylistSwipeResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (_, gesture) => panelModeRef.current && isHorizontalCoverSwipe(gesture.dx, gesture.dy),
    onMoveShouldSetPanResponder: (_, gesture) => panelModeRef.current && isHorizontalCoverSwipe(gesture.dx, gesture.dy),
    onPanResponderRelease: (_, gesture) => {
      const action = getCoverSwipeAction(gesture.dx, gesture.dy, gesture.vx, gesture.vy);
      if (action === "show-lyrics") selectPlayerPanel("lyrics");
      else if (action === "show-playlist") selectPlayerPanel("playlist");
    },
  }), [selectPlayerPanel]);
  // Touches inside the Lyrics/Playlist scroll area keep scrolling the list.
  const isPlayerPanelTouch = (pageY: number) => panelModeRef.current && pageY >= playerLayoutRef.current.panelTop;
  const playerVerticalResponder = useMemo(() => PanResponder.create({
    // Reference architecture: the whole expanded player (including the empty
    // background) is the draggable surface. Claiming empty-surface touches at
    // touch-down makes the drag work even when no button is under the finger.
    onStartShouldSetPanResponder: (event) => isExpandedRef.current && !isPlayerPanelTouch(event.nativeEvent.pageY),
    onMoveShouldSetPanResponderCapture: (_, gesture) => isExpandedRef.current && !isPlayerPanelTouch(touchStartYRef.current) && gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onMoveShouldSetPanResponder: (_, gesture) => isExpandedRef.current && !isPlayerPanelTouch(touchStartYRef.current) && gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      cancelAnimation(playerDismissOffset);
      setPlayerDragActive(true);
    },
    onPanResponderMove: (_, gesture) => {
      const height = playerLayoutRef.current.height;
      playerDismissOffset.value = Math.max(0, Math.min(height, gesture.dy));
    },
    onPanResponderRelease: (_, gesture) => {
      const height = playerLayoutRef.current.height;
      const shouldCollapse = gesture.dy > height * 0.5 || (gesture.vy > 0.75 && gesture.dy > 24);
      setPlayerDragActive(false);
      if (shouldCollapse) closePlayerRef.current();
      else playerDismissOffset.value = 0;
    },
    onPanResponderTerminate: () => {
      setPlayerDragActive(false);
      playerDismissOffset.value = 0;
    },
  }), [playerDismissOffset]);
  const miniPlayerResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponderCapture: (_, gesture) => !isExpandedRef.current && gesture.dy < -6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onMoveShouldSetPanResponder: (_, gesture) => !isExpandedRef.current && gesture.dy < -6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      cancelAnimation(playerDismissOffset);
      setPlayerDragActive(true);
      playerDismissOffset.value = playerLayoutRef.current.height;
      isExpandedRef.current = true;
      setIsExpanded(true);
    },
    onPanResponderMove: (_, gesture) => {
      // The sheet and the cover follow the finger 1:1.
      const height = playerLayoutRef.current.height;
      playerDismissOffset.value = Math.max(0, Math.min(height, height + gesture.dy));
    },
    onPanResponderRelease: (_, gesture) => {
      const height = playerLayoutRef.current.height;
      const offset = Math.max(0, Math.min(height, height + gesture.dy));
      // Past the middle (or a quick flick) the player finishes opening by
      // itself; otherwise it goes back down into the mini player.
      setPlayerDragActive(false);
      if (offset < height * 0.5 || gesture.vy < -0.6) animatePlayerOpenRef.current();
      else closePlayerRef.current();
    },
    onPanResponderTerminate: () => {
      setPlayerDragActive(false);
      closePlayerRef.current();
    },
  }), [playerDismissOffset]);
  const togglePlayRef = useRef<() => void>(() => undefined);
  const endHandled = useRef(false);
  const coverScanId = useRef(0);
  const lyricsRequestId = useRef(0);
  const libraryRefreshId = useRef(0);
  const libraryRefreshInFlight = useRef(false);
  const refreshLibraryRef = useRef<(manual?: boolean) => Promise<void>>(async () => undefined);
  const screenMountedRef = useRef(true);
  const playOperationId = useRef(0);
  const ignoreCoverTapUntilRef = useRef(0);
  const sourceTransitionQueueRef = useRef<Promise<void>>(Promise.resolve());
  const statusRef = useRef(status);
  const activeTrackRef = useRef(activeTrack);
  const requestedTrackRef = useRef<Track | null>(activeTrack);
  const playbackSpeedRef = useRef(playbackSpeed);
  const trashIdsRef = useRef<Set<string>>(trashIds);
  const playTrackRef = useRef<(track: Track, options?: PlayTrackOptions) => void>(() => undefined);
  const playbackResumeRef = useRef<PlaybackResume | null>(null);
  const restoredPlaybackRef = useRef(false);
  const configureNativeQueueRef = useRef<(track: Track, resolvedUri: string, mode: PlaybackMode, options?: { autoPlay?: boolean; startPosition?: number }) => Promise<boolean>>(async () => false);
  const backgroundPlaybackIntentRef = useRef(false);
  const transportCommandIntentRef = useRef<boolean | null>(null);
  statusRef.current = status;
  activeTrackRef.current = activeTrack;
  tracksRef.current = tracks;
  selectedFolderRef.current = selectedFolder;
  playbackSpeedRef.current = playbackSpeed;
  trashIdsRef.current = trashIds;

  useEffect(() => {
    screenMountedRef.current = true;
    return () => {
      screenMountedRef.current = false;
      coverScanId.current += 1;
      libraryRefreshId.current += 1;
      if (seekPreviewFrameRef.current !== null) cancelAnimationFrame(seekPreviewFrameRef.current);
      seekPreviewFrameRef.current = null;
      if (seekCommitTimerRef.current !== null) clearTimeout(seekCommitTimerRef.current);
      seekCommitTimerRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const stored = await AsyncStorage.getItem("one.trash.v1").catch(() => null);
      let entries = parseStoredTrash<Track>(parseStoredJson<unknown>(stored, []));
      if (entries.length === 0) {
        // Migra a lista antiga de faixas ocultas para a Lixeira.
        const legacy = parseStoredStringArray(await AsyncStorage.getItem("one.hiddenTrackIds.v1").catch(() => null));
        entries = legacy.map((id) => ({ track: { id, title: "", artist: "" } as Track, deletedAt: Date.now() }));
      }
      if (cancelled) return;
      // Não apagar arquivos externos automaticamente ao abrir o app: a
      // exclusão definitiva exige confirmação do usuário pelo Android. Manter
      // entradas antigas/expiradas também permite tentar novamente se o pedido
      // de exclusão tiver sido cancelado anteriormente.
      setTrash(entries);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    void AsyncStorage.setItem("one.trash.v1", JSON.stringify(trash)).catch(() => undefined);
  }, [trash]);

  useEffect(() => {
    AsyncStorage.getItem("one.favoriteTrackIds.v1").then((stored) => {
      if (stored) setFavoriteTrackIds(parseStoredStringArray(stored));
    }).catch(() => undefined);
  }, []);


  useEffect(() => {
    void AsyncStorage.setItem("one.favoriteTrackIds.v1", JSON.stringify(favoriteTrackIds)).catch(() => undefined);
  }, [favoriteTrackIds]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const stored = await AsyncStorage.getItem(APP_WALLPAPER_STORAGE_KEY);
        let wallpaper = parseStoredAppWallpaper(stored);
        if (wallpaper) {
          const info = await FileSystem.getInfoAsync(wallpaper.uri).catch(() => null);
          if (!info?.exists) wallpaper = null;
        }
        if (cancelled) return;
        appWallpaperRef.current = wallpaper;
        setAppWallpaper(wallpaper);
        if (!wallpaper) void AsyncStorage.removeItem(APP_WALLPAPER_STORAGE_KEY).catch(() => undefined);

        if (Platform.OS !== "android") return;
        const pendingResult = await ImagePicker.getPendingResultAsync();
        if (cancelled || !pendingResult) return;
        if ("code" in pendingResult) {
          console.warn("Android returned an ImagePicker recovery error:", pendingResult.message);
          return;
        }
        if (!pendingResult.canceled && pendingResult.assets[0]) {
          await saveAppWallpaperAsset(pendingResult.assets[0], false);
        }
      } catch (error) {
        if (!cancelled) console.warn("Could not restore the selected wallpaper:", error);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;
    // O Media3 cuida sozinho de foco de áudio, interrupções, "audio becoming
    // noisy" (fone desconectado) e reprodução em segundo plano.
    void audioPlayer.connect().catch(() => undefined);
  }, [audioPlayer]);

  const progressWidth = useRef(1);
  const seekStartTime = useRef(0);
  const seekPreviewRef = useRef<number | null>(null);
  const seekPreviewFrameRef = useRef<number | null>(null);
  const seekCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playbackTransitionRef = useRef(false);
  const audioSourceTrackRef = useRef<Track | null>(null);
  const skipRef = useRef<(direction: 1 | -1, openPlayer?: boolean) => void>(() => undefined);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    // Os controles da notificação/tela bloqueada mudam o MediaSession sem
    // passar pelo botão React. Manter a intenção em sincronia impede que uma
    // mudança de modo remonte a fila e religue uma faixa pausada remotamente.
    if (!playbackTransitionRef.current && playIntentRef.current === null) {
      const nativeIntent = Boolean(status?.playWhenReady || status?.playing);
      // Um status de progresso atrasado não deve desfazer o toque local. Assim
      // que o Media3 confirma o mesmo estado, a intent temporária é descartada.
      if (transportCommandIntentRef.current === null || transportCommandIntentRef.current === nativeIntent) {
        transportCommandIntentRef.current = null;
      }
      backgroundPlaybackIntentRef.current = nativeIntent;
    }
  }, [status?.playWhenReady, status?.playing]);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem("one.playbackSettings"),
      AsyncStorage.getItem("one.playbackResume.v1"),
    ]).then(([settingsValue, resumeValue]) => {
      let preferredSpeed = 1;
      if (settingsValue) {
        const settings = parseStoredJson(settingsValue, {} as { playMode?: PlaybackMode; playbackSpeed?: number });
        setPlayMode(settings.playMode === "auto" || settings.playMode === "repeat" ? settings.playMode : "off");
        preferredSpeed = normalizePlaybackSpeed(settings.playbackSpeed ?? 1);
        setPlaybackSpeed(preferredSpeed);
      }
      if (resumeValue) {
        const resume = parseStoredJson(resumeValue, {} as Partial<PlaybackResume>);
        const resumePosition = typeof resume.position === "number" && Number.isFinite(resume.position) ? resume.position : null;
        if (typeof resume.trackId === "string" && resumePosition !== null) {
          // O ponto de retomada pode ter sido escrito antes da última mudança
          // no controle; a preferência mais recente é a fonte de verdade.
          const resumeSpeed = settingsValue
            ? preferredSpeed
            : normalizePlaybackSpeed(typeof resume.speed === "number" ? resume.speed : 1);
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

  useEffect(() => {
    if (Platform.OS === "web" || !settingsLoaded || !status?.isLoaded) return;
    // Reaplica a preferência ao player nativo restaurado/reconectado, não só à UI.
    applyPlaybackRateWithPitchShift({ shouldCorrectPitch: true, setPlaybackRate: (next) => audioPlayer.setPlaybackRate(next) }, playbackSpeedRef.current);
  }, [audioPlayer, settingsLoaded, status?.isLoaded, playbackSpeed]);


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
    if (!activeTrack?.id || !status?.isLoaded || appState !== "active") return;
    const interval = setInterval(() => {
      void savePlaybackResume();
    }, 5000);
    return () => clearInterval(interval);
  }, [activeTrack?.id, appState, savePlaybackResume, status?.isLoaded]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    audioPlayer.setProgressUpdatesEnabled(AppState.currentState === "active");
    const subscription = AppState.addEventListener("change", (nextState) => {
      setAppState(nextState);
      audioPlayer.setProgressUpdatesEnabled(nextState === "active");
      debugMediaControl(`app state: ${nextState} track=${activeTrackRef.current?.id ?? "none"} playing=${statusRef.current?.playing ?? false} position=${statusRef.current?.currentTime ?? 0} duration=${statusRef.current?.duration ?? 0}`);
      if (nextState === "background" || nextState === "inactive") {
        if (statusRef.current?.playWhenReady || statusRef.current?.playing) backgroundPlaybackIntentRef.current = true;
        void savePlaybackResume();
      }
      if (nextState === "active") {
        const liveTrack = audioSourceTrackRef.current;
        if (liveTrack && activeTrackRef.current?.id !== liveTrack.id) {
          activeTrackRef.current = liveTrack;
          setActiveTrack(liveTrack);
        }
        // A intenção de um toque anterior não pode vencer o estado real do
        // Media3 depois que o processo React volta do background.
        transportCommandIntentRef.current = null;
        void audioPlayer.refreshStatus().then((refreshed) => {
          statusRef.current = refreshed;
          // O MediaSession é a fonte de verdade: não force play ao voltar,
          // pois o usuário pode ter pausado pela notificação/tela bloqueada.
          const nativePlaying = refreshed.playWhenReady || refreshed.playing;
          transportCommandIntentRef.current = nativePlaying;
          backgroundPlaybackIntentRef.current = nativePlaying;
        }).catch(() => undefined);
      }
    });
    return () => {
      subscription.remove();
      void savePlaybackResume();
    };
  }, [audioPlayer, savePlaybackResume]);

  useEffect(() => {
    const subscription = audioPlayer.addListener("favoriteToggle", () => {
      const current = activeTrackRef.current;
      if (current) toggleFavorite(current);
    });
    return () => subscription.remove();
  }, [audioPlayer]);

  useEffect(() => {
    const subscription = audioPlayer.addListener("queueEnded", () => {
      // STATE_ENDED é uma confirmação nativa e tem prioridade sobre qualquer
      // play otimista pendente de um toque ou comando remoto.
      updatePlayIntent(null);
      playIntentRef.current = null;
      transportCommandIntentRef.current = false;
      backgroundPlaybackIntentRef.current = false;
      statusRef.current = audioPlayer.currentStatus;
    });
    return () => subscription.remove();
  }, [audioPlayer, updatePlayIntent]);

  useEffect(() => {
    const current = activeTrackRef.current;
    // Trocar o modo remonta a fila sem reiniciar a música e sem disparar o
    // play quando ela estava pausada.
    if (current?.uri && nativeQueueConfiguredRef.current) {
      const currentId = current.id;
      const rebuild = sourceTransitionQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          // A seleção de uma faixa nova tem prioridade sobre uma remontagem de
          // modo agendada pelo render anterior.
          if (activeTrackRef.current?.id !== currentId || requestedTrackRef.current?.id !== currentId) return;
          playbackTransitionRef.current = true;
          try {
            await configureNativeQueueRef.current(current, current.uri!, playMode, {
              autoPlay: backgroundPlaybackIntentRef.current || statusRef.current?.playWhenReady === true,
              startPosition: statusRef.current?.currentTime ?? 0,
            });
            const refreshed = await audioPlayer.refreshStatus();
            if (activeTrackRef.current?.id === currentId) statusRef.current = refreshed;
          } finally {
            playbackTransitionRef.current = false;
          }
        });
      sourceTransitionQueueRef.current = rebuild.catch(() => {
        playbackTransitionRef.current = false;
      });
    }
  }, [audioPlayer, playMode]);

  useEffect(() => {
    if (!resumeStateLoaded || restoredPlaybackRef.current || tracks.length === 0) return;
    let cancelled = false;
    void audioPlayer.refreshStatus().then((nativeStatus) => {
      if (cancelled || restoredPlaybackRef.current) return;
      // O processo :playback pode ter continuado tocando enquanto o processo
      // React era recriado. Nunca remonte a fila nesse caso, pois isso pausaria
      // a faixa viva antes de a interface terminar de reconectar.
      if (nativeStatus.isLoaded && (nativeStatus.playing || nativeStatus.mediaItemIndex >= 0)) {
        restoredPlaybackRef.current = true;
        return;
      }
      const resumeTrackId = playbackResumeRef.current?.trackId;
      const resumeTrack = resumeTrackId && !trashIdsRef.current.has(resumeTrackId)
        ? tracks.find((track) => track.id === resumeTrackId)
        : undefined;
      if (!resumeTrack) return;
      restoredPlaybackRef.current = true;
      void playTrackRef.current(resumeTrack, { openPlayer: false, autoPlay: false, resumePosition: true });
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [audioPlayer, resumeStateLoaded, tracks]);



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
      await APP_LOGO_ASSET.downloadAsync();
      await audioPlayer.connect().catch(() => false);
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
      const storedCovers = await AsyncStorage.getItem("one.coverCache.v3").catch(() => null);
      let coverCache: Record<string, { uri: string; coverUri: string }> = {};
      coverCache = parseStoredRecord<typeof coverCache>(storedCovers);
      const storedMetadata = await AsyncStorage.getItem(METADATA_CACHE_KEY).catch(() => null);
      let metadataCache: Record<string, { uri: string; title: string; artist: string; album?: string; coverUri?: string; dominantColor?: string; coverColors?: string[]; bitrateMbps?: number }> = {};
      metadataCache = parseStoredRecord<typeof metadataCache>(storedMetadata);
      const baseTracks: Track[] = audioAssets.map((asset) => {
        const cacheEntry = metadataCache[asset.id];
        const cached = isAudioCacheForUri(cacheEntry, asset.uri) ? cacheEntry : undefined;
        const metadata = parseTrackMetadata(asset.filename, cached?.artist || (asset as unknown as { artist?: string }).artist, cached?.title);
        return {
          id: asset.id,
          title: cached?.title ?? metadata.title,
          artist: cached?.artist ?? metadata.artist,
          album: cached?.album,
          uri: asset.uri,
          duration: asset.duration,
          assetId: asset.id,
          coverUri: cached?.coverUri,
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
          const cachedCover = coverCache[asset.id];
          const cachedCoverUri = isAudioCacheForUri(cachedCover, localUri) ? cachedCover.coverUri : undefined;
          const metadataCoverUri = isAudioCacheForUri(cached, localUri) ? cached.coverUri : undefined;
          const coverUriToCheck = metadataCoverUri ?? cachedCoverUri;
          const coverInfo = coverUriToCheck ? await FileSystem.getInfoAsync(coverUriToCheck).catch(() => ({ exists: false })) : { exists: false };
          const existingCoverUri = coverInfo.exists ? coverUriToCheck : undefined;
          if (isAudioCacheForUri(cached, localUri) && (!metadataCoverUri || existingCoverUri)) {
            return { id: asset.id, title: cached.title, artist: cached.artist, album: cached.album, uri: localUri, duration: asset.duration, assetId: asset.id, coverUri: cached.coverUri ?? cachedCoverUri, dominantColor: cached.dominantColor, coverColors: cached.coverColors, bitrateMbps: cached.bitrateMbps } satisfies Track;
          }
          const embedded = await readEmbeddedAudioMetadata(localUri, false);
          const metadata = parseTrackMetadata(asset.filename, embedded?.artist || (asset as unknown as { artist?: string }).artist, embedded?.title);
          const enrichedTrack = { id: asset.id, title: isAudioCacheForUri(cached, localUri) ? cached.title : metadata.title, artist: isAudioCacheForUri(cached, localUri) ? cached.artist : metadata.artist, album: embedded?.album ?? cached?.album, uri: localUri, duration: asset.duration, assetId: asset.id, coverUri: embedded?.coverUri ?? existingCoverUri ?? cachedCoverUri, dominantColor: embedded?.dominantColor ?? cached?.dominantColor, coverColors: embedded?.coverColors ?? cached?.coverColors, bitrateMbps: bitrateToMbps(embedded?.bitrate) ?? cached?.bitrateMbps } satisfies Track;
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
      void persistMetadataCacheRecord(metadataCache).catch(() => undefined);
      // Artwork será carregado no fluxo da faixa ativa; não varrer tudo em background.
    } catch {
      if (!manual) setTracks([]);
    } finally {
      libraryRefreshInFlight.current = false;
      if (!screenMountedRef.current) return;
      setLoading(false);
      setRefreshing(false);
    }
  }, [audioPlayer]);

  refreshLibraryRef.current = refreshLibrary;

  useEffect(() => {
    void refreshLibrary();
  }, [refreshLibrary]);

  useEffect(() => {
    if (Platform.OS !== "android") return undefined;
    let cancelled = false;
    // Primeira execução: o diálogo do próprio Android ("Permitir execução
    // contínua do app em segundo plano?") é aberto direto, sem tela do app
    // antes. Depois de respondido, o app não insiste.
    const timer = setTimeout(() => {
      void (async () => {
        if (backgroundPromptAnsweredRef.current) return;
        const asked = await AsyncStorage.getItem(BACKGROUND_PLAYBACK_PROMPT_KEY).catch(() => null);
        if (cancelled || asked) return;
        if (await isIgnoringBatteryOptimizations()) {
          backgroundPromptAnsweredRef.current = true;
          await AsyncStorage.setItem(BACKGROUND_PLAYBACK_PROMPT_KEY, "1").catch(() => undefined);
          return;
        }
        backgroundPromptAnsweredRef.current = true;
        await AsyncStorage.setItem(BACKGROUND_PLAYBACK_PROMPT_KEY, "1").catch(() => undefined);
        await openBackgroundPlaybackSettings();
      })();
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);


  useEffect(() => {
    if (Platform.OS === "web") return;
    // Abre a conexão com o serviço Media3 assim que a tela existe, para a
    // notificação e a tela de bloqueio já estarem prontas na primeira música.
    void audioPlayer.connect().catch(() => undefined);
    return () => undefined;
  }, [audioPlayer]);

  const visibleTracks = useMemo(() => {
    const availableTracks = tracks.filter((track) => !trashIds.has(track.id));
    return filterTracksByQuery(availableTracks, searchQuery);
  }, [trashIds, tracks, searchQuery]);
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
    const trashTracks = trash.map((entry) => {
      const known = tracks.find((track) => track.id === entry.track.id);
      return known ? { ...known, ...entry.track } : entry.track;
    });
    const favoriteTracks = visibleTracks.filter((track) => favoriteTrackIds.includes(track.id));
    return [
      { id: "all", title: "Músicas", subtitle: `${visibleTracks.length} faixas`, tracks: visibleTracks, icon: "library-music" },
      { id: "favorites", title: "Favoritas", subtitle: `${favoriteTracks.length} salvas`, tracks: favoriteTracks, icon: "star" as const },
      ...albumFolders,
      { id: "trash", title: "Lixeira", subtitle: `${trashTracks.length} ${trashTracks.length === 1 ? "faixa" : "faixas"}`, tracks: trashTracks, icon: "delete" as const },
    ];
  }, [favoriteTrackIds, tracks, trash, visibleTracks]);

  const playlistFolders = useMemo(
    () => folders.filter((folder) => folder.id !== "all" && folder.id !== "favorites" && folder.id !== "trash"),
    [folders],
  );
  const playlistGroups = useMemo(() => {
    const PLAYLISTS_PER_GROUP = 12;
    const groups: TrackFolder[][] = [];
    for (let index = 0; index < playlistFolders.length; index += PLAYLISTS_PER_GROUP) {
      groups.push(playlistFolders.slice(index, index + PLAYLISTS_PER_GROUP));
    }
    return groups;
  }, [playlistFolders]);
  // Cada faixa tem até 12 playlists na horizontal. A faixa seguinte começa
  // abaixo somente depois do 12º card, sem quebrar em duas colunas.
  const playlistCardWidth = folderCardWidth;

  const selectedFolderId = selectedFolder?.id;
  useEffect(() => {
    if (!selectedFolderId) return;
    const refreshedFolder = folders.find((folder) => folder.id === selectedFolderId) ?? null;
    setSelectedFolder(refreshedFolder);
    selectedFolderRef.current = refreshedFolder;
  }, [folders, selectedFolderId]);

  /** Move faixas para a Lixeira. O arquivo só é apagado do aparelho após 30 dias. */
  function moveTracksToTrash(items: Track[]) {
    const unique = items.filter((track, index) => track?.id && items.findIndex((item) => item.id === track.id) === index);
    if (unique.length === 0) return;
    const now = Date.now();
    setTrash((entries) => {
      const existing = new Set(entries.map((entry) => entry.track.id));
      const added = unique.filter((track) => !existing.has(track.id)).map((track) => createTrashedEntry(track, now));
      return [...entries, ...added];
    });
    setFavoriteTrackIds((ids) => ids.filter((id) => !unique.some((track) => track.id === id)));
    const removedActive = activeTrack && unique.some((track) => track.id === activeTrack.id);
    if (removedActive) {
      playOperationId.current += 1;
      audioPlayer.pause();
      setActiveTrack(null);
      setIsExpanded(false);
    }
  }

  function removeTrackFromLibrary(track: Track) {
    setActionTrack(null);
    Alert.alert(
      "Excluir música do dispositivo?",
      `“${track.title}” será removida do armazenamento do celular. O Android poderá pedir confirmação.`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Excluir do dispositivo", style: "destructive", onPress: () => { void permanentlyDeleteTrack(track); } },
      ],
    );
  }

  async function permanentlyDeleteTrack(track: Track) {
    const assetId = track.assetId ?? track.id;
    if (Platform.OS === "web" || !assetId) {
      Alert.alert("Não foi possível excluir", "O identificador do arquivo não está disponível. A música permanece na biblioteca.");
      return;
    }
    const result = await deleteMediaLibraryAssets([assetId], async (id) => await MediaLibrary.deleteAssetsAsync([id]));
    if (result.deletedIds.length !== 1) {
      // Keep a retryable in-app copy if Android denied/canceled the request.
      moveTracksToTrash([track]);
      Alert.alert("Música não excluída", "O Android não confirmou a exclusão. A música foi mantida na Lixeira do app; tente novamente por lá.");
      return;
    }

    setTracks((items) => items.filter((item) => item.id !== track.id));
    setTrash((items) => items.filter((item) => item.track.id !== track.id));
    setFavoriteTrackIds((items) => items.filter((id) => id !== track.id));
    setSelectedFolder((folder) => {
      if (!folder) return folder;
      const updated = { ...folder, tracks: folder.tracks.filter((item) => item.id !== track.id) };
      selectedFolderRef.current = updated;
      return updated;
    });
    if (activeTrackRef.current?.id === track.id) {
      playOperationId.current += 1;
      audioPlayer.stop();
      activeTrackRef.current = null;
      audioSourceTrackRef.current = null;
      setActiveTrack(null);
      setIsExpanded(false);
    }
  }

  function removeFolderFromLibrary(folder: TrackFolder) {
    setActionFolder(null);
    if (folder.id === "all" || folder.id === "favorites" || folder.id === "trash") return;
    const items = folder.tracks.filter((track) => track.assetId || track.id);
    Alert.alert(
      "Excluir músicas do dispositivo?",
      `“${folder.title}” é uma coleção por artista, não uma pasta física. Serão solicitadas as exclusões de ${items.length} arquivo(s) desta coleção. Essa ação não pode ser desfeita.`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Excluir arquivos", style: "destructive", onPress: () => { void (async () => {
          const ids = items.map((track) => track.assetId ?? track.id);
          const result = await deleteMediaLibraryAssets(ids, async (id) => await MediaLibrary.deleteAssetsAsync([id]));
          const deleted = new Set(result.deletedIds);
          const removedTracks = items.filter((track) => deleted.has(track.assetId ?? track.id));
          const failedTracks = items.filter((track) => !deleted.has(track.assetId ?? track.id));
          const removedTrackIds = new Set(removedTracks.map((track) => track.id));
          if (failedTracks.length) moveTracksToTrash(failedTracks);
          if (removedTracks.length) {
            setTracks((current) => current.filter((track) => !deleted.has(track.assetId ?? track.id)));
            setFavoriteTrackIds((current) => current.filter((id) => !removedTrackIds.has(id)));
            if (activeTrackRef.current && removedTrackIds.has(activeTrackRef.current.id)) {
              playOperationId.current += 1;
              audioPlayer.stop();
              activeTrackRef.current = null;
              audioSourceTrackRef.current = null;
              setActiveTrack(null);
              setIsExpanded(false);
            }
          }
          if (failedTracks.length) Alert.alert("Exclusão parcial", `${removedTracks.length} arquivo(s) excluído(s). ${failedTracks.length} permaneceram na Lixeira; o Android pode ter negado ou cancelado a permissão.`);
          if (selectedFolder?.id === folder.id) { setSelectedFolder(null); selectedFolderRef.current = null; }
        })(); } },
      ],
    );
  }

  function favoriteSelection(trackIds: string[]) {
    setFavoriteTrackIds((items) => Array.from(new Set([...items, ...trackIds])));
  }

  function trashSelection(trackIds: string[]) {
    const folder = selectionFolder;
    if (!folder) return;
    const selectedTracks = folder.tracks.filter((track) => trackIds.includes(track.id));
    if (selectedTracks.length === 0) return;
    Alert.alert(
      "Excluir músicas do dispositivo?",
      `“${folder.title}” é uma coleção da biblioteca, não uma pasta física. Serão solicitadas as exclusões de ${selectedTracks.length} arquivo(s). Essa ação não pode ser desfeita.`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Excluir arquivos", style: "destructive", onPress: () => { void (async () => {
          const ids = selectedTracks.map((track) => track.assetId ?? track.id);
          const result = await deleteMediaLibraryAssets(ids, async (id) => await MediaLibrary.deleteAssetsAsync([id]));
          const deleted = new Set(result.deletedIds);
          const failedTracks = selectedTracks.filter((track) => !deleted.has(track.assetId ?? track.id));
          const deletedTracks = selectedTracks.filter((track) => deleted.has(track.assetId ?? track.id));
          const deletedTrackIds = new Set(deletedTracks.map((track) => track.id));
          if (failedTracks.length) moveTracksToTrash(failedTracks);
          if (deletedTracks.length) {
            setTracks((current) => current.filter((track) => !deleted.has(track.assetId ?? track.id)));
            setFavoriteTrackIds((current) => current.filter((id) => !deletedTrackIds.has(id)));
            if (activeTrackRef.current && deletedTrackIds.has(activeTrackRef.current.id)) {
              playOperationId.current += 1;
              audioPlayer.stop();
              activeTrackRef.current = null;
              audioSourceTrackRef.current = null;
              setActiveTrack(null);
              setIsExpanded(false);
            }
          }
          if (failedTracks.length) Alert.alert("Exclusão parcial", `${deletedTracks.length} arquivo(s) excluído(s). ${failedTracks.length} permaneceram na Lixeira do app porque o Android não confirmou a exclusão.`);
        })(); } },
      ],
    );
  }

  function restoreSelection(trackIds: string[]) {
    setTrash((entries) => entries.filter((entry) => !trackIds.includes(entry.track.id)));
  }

  async function deleteTrashSelection(trackIds: string[]) {
    const removed = trash.filter((entry) => trackIds.includes(entry.track.id));
    const assetIds = removed.map((entry) => entry.track.assetId).filter((id): id is string => Boolean(id));
    if (Platform.OS === "web" || assetIds.length === 0) {
      Alert.alert("Não foi possível excluir", "Não há arquivos locais válidos selecionados para exclusão.");
      return;
    }
    const result = await deleteMediaLibraryAssets(assetIds, async (id) => await MediaLibrary.deleteAssetsAsync([id]));
    const deleted = new Set(result.deletedIds);
    const failed = new Set(result.failedIds);
    setTrash((entries) => entries.filter((entry) => {
      if (!trackIds.includes(entry.track.id)) return true;
      const assetId = entry.track.assetId ?? entry.track.id;
      // Entries without an asset id and any denied/canceled deletion stay retryable.
      return !deleted.has(assetId) || failed.has(assetId);
    }));
    if (result.failedIds.length > 0) {
      Alert.alert("Algumas músicas não foram excluídas", "Os arquivos recusados ou cancelados continuam na Lixeira para você tentar novamente.");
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

  async function saveAppWallpaperAsset(asset: ImagePicker.ImagePickerAsset, showErrors = true) {
    let copiedUri: string | null = null;
    try {
      const type = getWallpaperMediaType(asset);
      if (!type) {
        if (showErrors) Alert.alert("Formato não reconhecido", "Escolha uma imagem compatível para usar como wallpaper.");
        return false;
      }

      const documentsDirectory = FileSystem.documentDirectory;
      if (!documentsDirectory) {
        if (showErrors) Alert.alert("Não foi possível salvar", "O armazenamento interno do app não está disponível.");
        return false;
      }
      const wallpaperDirectory = `${documentsDirectory}wallpapers/`;
      const directoryInfo = await FileSystem.getInfoAsync(wallpaperDirectory).catch(() => null);
      if (!directoryInfo?.exists) await FileSystem.makeDirectoryAsync(wallpaperDirectory, { intermediates: true });

      const extensionFromAsset = `${asset.fileName ?? ""} ${asset.uri}`.match(/\.(avif|heic|heif|png|jpe?g|webp|gif|bmp)(?:[?#\s]|$)/i)?.[1]?.toLowerCase();
      const extensionByMime: Record<string, string> = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/heic": "heic",
        "image/heif": "heif",
        "image/avif": "avif",
      };
      const extension = extensionFromAsset ?? (asset.mimeType ? extensionByMime[asset.mimeType.toLowerCase()] : undefined) ?? "jpg";
      copiedUri = `${wallpaperDirectory}user-wallpaper-${Date.now()}.${extension}`;
      await FileSystem.copyAsync({ from: asset.uri, to: copiedUri });

      const nextWallpaper: AppWallpaper = { type, uri: copiedUri };
      await AsyncStorage.setItem(APP_WALLPAPER_STORAGE_KEY, JSON.stringify(nextWallpaper));
      const previousUri = appWallpaperRef.current?.uri;
      appWallpaperRef.current = nextWallpaper;
      failedWallpaperUrisRef.current.delete(copiedUri);
      setAppWallpaper(nextWallpaper);
      setSettingsOpen(false);
      if (previousUri?.startsWith(wallpaperDirectory)) {
        void FileSystem.deleteAsync(previousUri, { idempotent: true }).catch(() => undefined);
      }
      return true;
    } catch (error) {
      if (copiedUri) void FileSystem.deleteAsync(copiedUri, { idempotent: true }).catch(() => undefined);
      console.warn("Could not copy the selected wallpaper into app storage:", error);
      if (showErrors) Alert.alert("Não foi possível definir o wallpaper", "Tente escolher outra imagem compatível.");
      return false;
    }
  }

  async function pickAppWallpaper() {
    if (Platform.OS === "web") {
      Alert.alert("Wallpaper", "A seleção de wallpaper está disponível no app para celular.");
      return;
    }
    if (wallpaperPickerActiveRef.current) return;
    wallpaperPickerActiveRef.current = true;
    try {
      const rewarded = await showRewardedWallpaperAd();
      if (!rewarded) {
        Alert.alert("Assista ao anúncio para continuar", "Depois que o anúncio premiado terminar, você poderá escolher o wallpaper.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.85,
      });
      if (!result.canceled && result.assets[0]) await saveAppWallpaperAsset(result.assets[0]);
    } catch (error) {
      console.warn("Could not open the wallpaper picker:", error);
      Alert.alert("Não foi possível definir o wallpaper", "Tente escolher outra imagem compatível.");
    } finally {
      wallpaperPickerActiveRef.current = false;
    }
  }

  function handleWallpaperRenderError(uri: string) {
    if (appWallpaperRef.current?.uri !== uri || failedWallpaperUrisRef.current.has(uri)) return;
    failedWallpaperUrisRef.current.add(uri);
    appWallpaperRef.current = null;
    setAppWallpaper(null);
    Alert.alert("Wallpaper não exibido", "A mídia foi mantida no dispositivo. Tente selecioná-la novamente ou escolha outro arquivo.");
  }

  async function removeAppWallpaper() {
    try {
      await AsyncStorage.removeItem(APP_WALLPAPER_STORAGE_KEY);
      const previousUri = appWallpaper?.uri;
      setAppWallpaper(null);
      setSettingsOpen(false);
      if (previousUri) void FileSystem.deleteAsync(previousUri, { idempotent: true }).catch(() => undefined);
    } catch {
      Alert.alert("Não foi possível remover", "Tente novamente para remover o wallpaper.");
    }
  }

  function setPlaybackRateWithPitch(rate: number) {
    // O Media3 já aplica a velocidade sem alterar o tom (pitch correction).
    applyPlaybackRateWithPitchShift({ shouldCorrectPitch: true, setPlaybackRate: (next) => audioPlayer.setPlaybackRate(next) }, rate);
  }

  async function playAudioWithRetry(isCurrentOperation?: () => boolean): Promise<boolean> {
    return ensureNativePlaybackStarted({
      play: () => audioPlayer.play(),
      isPlaying: () => audioPlayer.currentStatus?.playing === true,
      isCurrent: isCurrentOperation,
    });
  }

  // A capa e o título vão para a notificação/tela de bloqueio direto na
  // MediaSession. O Media3 mantém a reprodução enquanto troca só a metadata.
  const syncMediaControlMetadata = useCallback((track: Track, _duration = 0) => {
    if (Platform.OS === "web") return;
    // Uma capa descoberta depois da troca não pode sobrescrever a faixa atual.
    const current = activeTrackRef.current;
    if (!current || current.id !== track.id) return;
    void audioPlayer.updateMetadata({
      mediaId: track.id,
      title: track.title,
      artist: track.artist,
      artwork: track.coverUri ?? "",
    }).catch(() => undefined);
  }, [audioPlayer]);

  useEffect(() => {
    if ((!nativeQueueConfiguredRef.current && !status?.mediaItemId) || playbackTransitionRef.current || playIntentRef.current !== null) return;
    const nativeStatus = status as (typeof status & { mediaItemIndex?: number; mediaItemUri?: string; mediaItemId?: string; mediaItemTitle?: string; mediaItemArtist?: string }) | null;
    const index = Number(nativeStatus?.mediaItemIndex);
    const nextTrack = Number.isInteger(index) && index >= 0 ? nativeQueueTracksRef.current[index] : undefined;
    const restoredTrack = nextTrack
      ?? (nativeStatus?.mediaItemId ? tracksRef.current.find((item) => item.id === nativeStatus.mediaItemId) : undefined)
      ?? (nativeStatus?.mediaItemUri ? tracksRef.current.find((item) => item.uri === nativeStatus.mediaItemUri) : undefined);
    if (!restoredTrack || activeTrackRef.current?.id === restoredTrack.id) return;
    const current = { ...restoredTrack, uri: nativeStatus?.mediaItemUri || restoredTrack.uri };
    activeTrackRef.current = current;
    audioSourceTrackRef.current = current;
    requestedTrackRef.current = current;
    endHandled.current = false;
    setActiveTrack(current);
    syncMediaControlMetadata(current, status?.duration || current.duration || 0);
    // A fila pode ter sido criada antes de a capa embutida terminar de ser
    // extraída. Resolva-a na troca automática para não reutilizar a capa
    // da faixa anterior na notificação. No Android, a leitura nativa também
    // salva a capa no cache interno; readEmbeddedCover é apenas o fallback JS
    // e não deve ser usado como caminho principal aqui.
    if (!current.coverUri && current.uri) {
      void readEmbeddedAudioMetadata(current.uri, true).then(async (metadata) => {
        const coverUri = metadata?.coverUri ?? await readEmbeddedCover(current.uri);
        if (!coverUri || activeTrackRef.current?.id !== current.id) return;
        const withCover = {
          ...current,
          coverUri,
          dominantColor: metadata?.dominantColor ?? current.dominantColor,
          coverColors: metadata?.coverColors ?? current.coverColors,
        };
        activeTrackRef.current = withCover;
        setActiveTrack((item) => item?.id === current.id ? withCover : item);
        setTracks((items) => items.map((item) => item.id === current.id ? { ...item, ...withCover } : item));
        void persistMetadataCacheEntry(current.id, {
          uri: current.uri ?? "",
          title: withCover.title,
          artist: withCover.artist,
          album: withCover.album,
          coverUri: withCover.coverUri,
          dominantColor: withCover.dominantColor,
          coverColors: withCover.coverColors,
          bitrateMbps: withCover.bitrateMbps,
        }).catch(() => undefined);
        syncMediaControlMetadata(withCover, statusRef.current?.duration || withCover.duration || 0);
      }).catch(() => undefined);
    }
  }, [status, syncMediaControlMetadata]);

  configureNativeQueueRef.current = configureNativeQueue;
  /**
   * Monta a fila nativa do Media3. `autoPlay` e `startPosition` permitem
   * remontar a fila (por exemplo ao trocar o modo de repetição) sem reiniciar
   * a música nem começar a tocar quando ela estava pausada.
   */
  async function configureNativeQueue(
    track: Track,
    resolvedUri: string,
    mode: PlaybackMode,
    options: { autoPlay?: boolean; startPosition?: number; queueSnapshot?: Track[] } = {},
  ): Promise<boolean> {
    if (Platform.OS === "web") return false;
    if (!audioPlayer.available) return false;
    const sourceTracks = options.queueSnapshot?.length ? options.queueSnapshot : (selectedFolderRef.current?.tracks ?? tracksRef.current).length > 0 ? (selectedFolderRef.current?.tracks ?? tracksRef.current) : [track];
    const playlistTracks = sourceTracks.map((item) => item.id === track.id ? { ...item, ...track, uri: resolvedUri } : item).filter((item) => typeof item.uri === "string" && item.uri.length > 0);
    // Keep the full queue in every mode so MediaSession always advertises the
    // next/previous controls. REPEAT_MODE_OFF still advances normally and only
    // stops after the final queued item; it does not repeat the playlist.
    const queueTracks = playlistTracks;
    const startIndex = Math.max(0, queueTracks.findIndex((item) => item.id === track.id));
    const nativeRepeatMode = mode === "repeat" ? 1 : mode === "auto" ? 2 : 0;
    nativeQueueTracksRef.current = queueTracks;
    nativeQueueConfiguredRef.current = true;
    // A chamada antiga era `void audioPlayer.setNativeQueue(...)`; agora ela
    // é aguardada para impedir que duas trocas de pasta ocorram juntas.
    return audioPlayer.setNativeQueue(
      JSON.stringify(queueTracks.map((item) => ({ id: item.id, uri: item.uri, title: item.title, artist: item.artist, album: "Six Player", artwork: item.coverUri ?? "" }))),
      startIndex,
      nativeRepeatMode,
      { autoPlay: options.autoPlay !== false, startPosition: options.startPosition ?? 0 },
    );
  }

  async function playTrack(track: Track, options: PlayTrackOptions = {}) {
    debugMediaControl(`track change requested id=${track.id} title=${track.title} autoPlay=${options.autoPlay !== false} openPlayer=${options.openPlayer !== false}`);
    setPendingMiniTrack(track);
    requestedTrackRef.current = track;
    const previouslyLoadedTrack = audioSourceTrackRef.current;
    const operationId = ++playOperationId.current;
    const isCurrentOperation = () => operationId === playOperationId.current;
    const shouldPlay = options.autoPlay !== false;
    const requestedQueueSnapshot = (selectedFolderRef.current?.tracks ?? tracksRef.current).slice();
    backgroundPlaybackIntentRef.current = shouldPlay;
    playbackTransitionRef.current = true;
    updatePlayIntent(shouldPlay ? true : null);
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
      if (!uri) { playbackTransitionRef.current = false; requestedTrackRef.current = activeTrackRef.current; setPendingMiniTrack(null); updatePlayIntent(null); return; }
      const artworkMetadataPromise = track.coverUri
        ? Promise.resolve(undefined)
        : readEmbeddedAudioMetadata(uri, true);
      const coverPromise = track.coverUri
        ? Promise.resolve(track.coverUri)
        : artworkMetadataPromise.then(async (metadata) => metadata?.coverUri ?? await readEmbeddedCover(uri));
      if (!isCurrentOperation()) return;
      // A fila inicial já leva a capa do arquivo atual. Isso evita que a
      // notificação/tela bloqueada mostre o logo ou a capa da faixa anterior.
      const coverUri = await coverPromise;
      if (!isCurrentOperation()) return;
      const nextTrack = { ...track, uri, coverUri: coverUri ?? track.coverUri };
      // Keep notification metadata tied to the source actually loaded by the
      // native player instead of the requested (but not yet audible) track.

      // ExoPlayer does not safely accept overlapping replace calls. A quick
      // next/previous sequence used to let stale operations replace the source
      // while a newer one was still preparing, which could kill the Android app.
      const replaceTask = sourceTransitionQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          if (!isCurrentOperation()) return;
          await audioPlayer.pause();
          const previousSnapshot = audioPlayer.currentStatus;
          debugMediaControl(`player replace id=${track.id} uri=${uri}`);
          // A fila deve ser carregada pausada. Só acionamos play depois de o
          // carregamento terminar e ainda existir intenção atual de reproduzir.
          let nativeQueue = false;
          const sourceReady = await waitForReplacedSource({
            replace: async () => {
              nativeQueue = await configureNativeQueue(nextTrack, uri, playModeRef.current, { autoPlay: false, queueSnapshot: requestedQueueSnapshot });
              if (!nativeQueue) await audioPlayer.replace({ uri }, false);
            },
            getStatus: () => audioPlayer.currentStatus,
            subscribe: (listener) => audioPlayer.addListener("playbackStatusUpdate", listener),
            isCurrent: isCurrentOperation,
            targetId: track.id,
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
      setPendingMiniTrack(null);
      syncMediaControlMetadata(nextTrack, audioPlayer.duration || nextTrack.duration || 0);
      const autoPlayAllowed = () => isCurrentOperation() && userPausedOperationRef.current !== operationId;
      if (shouldPlay && autoPlayAllowed()) {
        const playbackStarted = await playAudioWithRetry(autoPlayAllowed);
        if (playbackStarted && isCurrentOperation()) {
          // ensureNativePlaybackStarted confirma playing no status nativo, mas
          // o evento React pode chegar um frame depois de o play otimista ser
          // removido. Publique a confirmação imediatamente para o glyph.
          const confirmedStatus = audioPlayer.currentStatus;
          statusRef.current = confirmedStatus;
          transportCommandIntentRef.current = confirmedStatus.playWhenReady || confirmedStatus.playing;
          backgroundPlaybackIntentRef.current = true;
        }
        if (!playbackStarted && autoPlayAllowed()) {
          // Se o Android pausou pela notificação durante o buffer, não deixe
          // um play tardio começar a tocar depois de a interface mostrar pausa.
          // A falha também não deve cair no catch, que recuperava a faixa antiga
          // enviando outro play e podia desfazer a pausa remota.
          debugMediaControl(`autoplay not confirmed; keep native player paused id=${track.id}`);
          await audioPlayer.pause();
          const pausedStatus = await audioPlayer.refreshStatus();
          if (!isCurrentOperation()) return;
          statusRef.current = pausedStatus;
          transportCommandIntentRef.current = pausedStatus.playWhenReady;
          backgroundPlaybackIntentRef.current = false;
        }
      }
      if (isCurrentOperation()) {
        const pausedByUser = userPausedOperationRef.current === operationId;
        if (pausedByUser) {
          // Um play já enviado pode terminar depois do toque em pausar.
          // Reaplicar e confirmar a pausa antes de remover o estado otimista.
          await audioPlayer.pause();
          const pausedStatus = await audioPlayer.refreshStatus();
          statusRef.current = pausedStatus;
          transportCommandIntentRef.current = pausedStatus.playWhenReady;
        }
        updatePlayIntent(null);
      }
      debugMediaControl(`track active id=${nextTrack.id} playing=${statusRef.current?.playing ?? false} position=${statusRef.current?.currentTime ?? 0} duration=${audioPlayer.duration || nextTrack.duration || 0}`);

      if (!isCurrentOperation()) return;
      const artworkMetadata = await artworkMetadataPromise.catch(() => undefined);
      if (!isCurrentOperation()) return;
      if (coverUri || artworkMetadata?.dominantColor || artworkMetadata?.coverColors) {
        const trackWithCover = { ...nextTrack, coverUri: coverUri ?? nextTrack.coverUri, dominantColor: artworkMetadata?.dominantColor ?? nextTrack.dominantColor, coverColors: artworkMetadata?.coverColors ?? nextTrack.coverColors };
        activeTrackRef.current = trackWithCover;
        setActiveTrack((current) => current?.id === track.id ? trackWithCover : current);
        setTracks((current) => current.map((item) => item.id === track.id ? { ...item, ...trackWithCover } : item));
        void persistMetadataCacheEntry(track.id, {
          uri,
          title: trackWithCover.title,
          artist: trackWithCover.artist,
          album: trackWithCover.album,
          coverUri: trackWithCover.coverUri,
          dominantColor: trackWithCover.dominantColor,
          coverColors: trackWithCover.coverColors,
          bitrateMbps: trackWithCover.bitrateMbps,
        }).catch(() => undefined);
        syncMediaControlMetadata(trackWithCover, audioPlayer.duration || trackWithCover.duration || 0);
      }
    } catch {
      playbackTransitionRef.current = false;
      if (!isCurrentOperation()) return;
      setPendingMiniTrack(null);
      updatePlayIntent(null);
      // Consulte a sessão antes de qualquer recuperação: um pause acionado na
      // notificação não passa pelo toggle React e deve continuar prevalecendo.
      const recoveryStatus = await audioPlayer.refreshStatus();
      if (!isCurrentOperation()) return;
      statusRef.current = recoveryStatus;
      backgroundPlaybackIntentRef.current = recoveryStatus.playWhenReady;
      const loadedTrack = audioSourceTrackRef.current;
      if (loadedTrack && audioPlayer.currentStatus?.isLoaded) {
        if (loadedTrack.id !== track.id) {
          activeTrackRef.current = loadedTrack;
          requestedTrackRef.current = loadedTrack;
          setActiveTrack(loadedTrack);
          syncMediaControlMetadata(loadedTrack, audioPlayer.currentStatus.duration || loadedTrack.duration || 0);
        } else if (previouslyLoadedTrack && previouslyLoadedTrack.id !== track.id) {
          requestedTrackRef.current = previouslyLoadedTrack;
          void playTrack(previouslyLoadedTrack, { openPlayer: false, autoPlay: false });
        }
      } else if (previouslyLoadedTrack && previouslyLoadedTrack.id !== track.id) {
        requestedTrackRef.current = previouslyLoadedTrack;
        void playTrack(previouslyLoadedTrack, { openPlayer: false, autoPlay: false });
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
    // Uma pausa acionada pela notificação não passa pelo toggle React. Quando
    // o Media3 confirma playWhenReady=false e playing=false, a notificação é
    // a fonte de verdade e qualquer intenção otimista antiga deve ser limpa.
    if (playbackTransitionRef.current || playIntentRef.current !== null) return;
    if (status && !status.playWhenReady && !status.playing) {
      transportCommandIntentRef.current = false;
      backgroundPlaybackIntentRef.current = false;
    }
  }, [status, status?.playWhenReady, status?.playing, status?.mediaItemIndex]);

  togglePlayRef.current = useCallback(() => {
    if (!activeTrack) return;
    debugMediaControl(`play/pause requested track=${activeTrack.id} current=${statusRef.current?.playing ? "playing" : "paused"} intent=${playIntentRef.current}`);
    const intent = playIntentRef.current;
    if (intent !== null) {
      // A track change is still being prepared: flip the requested state
      // instead of reading the transient native "paused" status.
      if (intent) {
        backgroundPlaybackIntentRef.current = false;
        userPausedOperationRef.current = playOperationId.current;
        updatePlayIntent(false);
        audioPlayer.pause();
      } else {
        backgroundPlaybackIntentRef.current = true;
        userPausedOperationRef.current = 0;
        updatePlayIntent(true);
      }
      return;
    }
    const currentPlaying = transportCommandIntentRef.current ?? Boolean(statusRef.current?.playWhenReady || statusRef.current?.playing || status?.playWhenReady || status?.playing);
    if (currentPlaying) {
      transportCommandIntentRef.current = false;
      backgroundPlaybackIntentRef.current = false;
      void audioPlayer.pause().then(() => audioPlayer.refreshStatus()).then((next) => {
        statusRef.current = next;
        transportCommandIntentRef.current = next.playWhenReady;
      }).catch(() => { transportCommandIntentRef.current = null; });
    } else {
      transportCommandIntentRef.current = true;
      backgroundPlaybackIntentRef.current = true;
      const currentStatus = statusRef.current ?? status;
      if ((currentStatus?.duration ?? 0) > 0 && (currentStatus?.currentTime ?? 0) >= (currentStatus?.duration ?? 0) - 0.25) {
        void audioPlayer.seekTo(0).catch(() => undefined);
      }
      void audioPlayer.play().then(() => audioPlayer.refreshStatus()).then((next) => {
        statusRef.current = next;
        transportCommandIntentRef.current = next.playWhenReady;
      }).catch(() => { transportCommandIntentRef.current = null; });
    }
  }, [activeTrack, audioPlayer, status, updatePlayIntent]);

  function publishSeekPreview(value: number | null) {
    seekPreviewRef.current = value;
    if (seekPreviewFrameRef.current !== null) return;
    seekPreviewFrameRef.current = requestAnimationFrame(() => {
      seekPreviewFrameRef.current = null;
      setSeekPreviewTime(seekPreviewRef.current);
    });
  }

  const commitSeek = useCallback((time: number, preservePlayback = false) => {
    const duration = statusRef.current?.duration || activeTrackRef.current?.duration || 0;
    const target = Math.max(0, Math.min(
      duration > 0 ? duration : Number.MAX_SAFE_INTEGER,
      Number.isFinite(time) ? time : 0,
    ));
    const resumeAfterSeek = preservePlayback && seekPlaybackWasPlaying.current;
    if (preservePlayback) updatePlayIntent(resumeAfterSeek);
    setSeekCommitTime(target);
    void audioPlayer.seekTo(target).then(() => audioPlayer.refreshStatus()).then(async (next) => {
      const finalStatus = resumeAfterSeek && !next.playWhenReady
        ? await audioPlayer.play().then(() => audioPlayer.refreshStatus())
        : next;
      if (preservePlayback) updatePlayIntent(null);
      transportCommandIntentRef.current = finalStatus.playWhenReady;
      statusRef.current = finalStatus;
    }).catch((error) => {
      console.warn("Seek não confirmado pelo player:", error);
      if (preservePlayback) updatePlayIntent(null);
      setSeekCommitTime(null);
    });
    if (seekCommitTimerRef.current !== null) clearTimeout(seekCommitTimerRef.current);
    seekCommitTimerRef.current = setTimeout(() => {
      seekCommitTimerRef.current = null;
      setSeekCommitTime(null);
    }, 2200);
  }, [audioPlayer, updatePlayIntent]);

  const seekTrackLeftRef = useRef(0);
  seekTrackLeftRef.current = playerLayout.progressTrackLeft;
  const seekTimeAt = (pageX: number) => {
    const duration = statusRef.current?.duration || activeTrackRef.current?.duration || 0;
    if (!duration || !progressWidth.current) return null;
    const x = pageX - seekTrackLeftRef.current;
    return Math.max(0, Math.min(duration, (x / progressWidth.current) * duration));
  };
  const seekResponder = useMemo(() => PanResponder.create({
    // The timeline has a tall invisible touch strip and claims the touch at
    // touch-down, so tapping or sliding anywhere on it moves the song.
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dx) > 4 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      const tappedTime = seekTimeAt(event.nativeEvent.pageX) ?? statusRef.current?.currentTime ?? 0;
      seekStartTime.current = tappedTime;
      seekPlaybackWasPlaying.current = playIntentRef.current ?? Boolean(statusRef.current?.playWhenReady || statusRef.current?.playing);
      updatePlayIntent(seekPlaybackWasPlaying.current);
      setSeekCommitTime(null);
      setSeekActive(true);
      publishSeekPreview(tappedTime);
    },
    onPanResponderMove: (_, gesture) => {
      const nextTime = seekTimeAt(gesture.moveX);
      if (nextTime === null) return;
      publishSeekPreview(nextTime);
    },
    onPanResponderRelease: () => {
      const finalTime = seekPreviewRef.current;
      if (finalTime !== null) {
        commitSeek(finalTime, true);
      }
      seekStartTime.current = finalTime ?? statusRef.current?.currentTime ?? seekStartTime.current;
      publishSeekPreview(null);
      setSeekActive(false);
    },
    onPanResponderTerminate: () => {
      seekStartTime.current = statusRef.current?.currentTime ?? seekStartTime.current;
      publishSeekPreview(null);
      setSeekCommitTime(null);
      setSeekActive(false);
      updatePlayIntent(null);
    },
  }), [commitSeek, updatePlayIntent]);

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
    const nextIndex = getNextQueueIndex(safeIndex, availableTracks.length, direction, false);
    const nextTrack = availableTracks[nextIndex];
    // Advance the ref immediately so consecutive notification taps calculate
    // from the latest requested track instead of the still-rendering old one.
    requestedTrackRef.current = nextTrack;
    void playTrack(nextTrack, { openPlayer, autoPlay: true });
  }
  playTrackRef.current = playTrack;
  skipRef.current = skip;


  const activeCover = useMemo(
    () => {
      const coverUri = pendingMiniTrack ? pendingMiniTrack.coverUri : activeTrack?.coverUri;
      const displayUri = coverUri;
      return displayUri ? { uri: displayUri } : USER_LOGO;
    },
    [activeTrack?.coverUri, pendingMiniTrack],
  );
  const miniTrack = pendingMiniTrack ?? activeTrack;
  const displayTrack = pendingMiniTrack ?? activeTrack!;
  useEffect(() => {
    const uri = activeTrack?.coverUri;
    if (!uri) return;
    void Image.prefetch(uri).catch(() => false);
  }, [activeTrack?.coverUri]);
  const searchWidth = Math.min(190, Math.max(96, layoutWidth - insets.left - insets.right - 104)) * layoutScale;
  const progressDuration = status?.duration || activeTrack?.duration || 1;
  const displayedCurrentTime = seekPreviewTime ?? seekCommitTime ?? status?.currentTime ?? 0;
  const remainingTime = Math.max(0, progressDuration - displayedCurrentTime);
  const progressPercent = Math.max(0, Math.min(100, (displayedCurrentTime / progressDuration) * 100));
  const retryLyrics = useCallback(() => {
    lyricsRetryTrackIdRef.current = activeTrackRef.current?.id ?? null;
    setLyricsReloadAttempt((attempt) => attempt + 1);
  }, []);
  const seekToLyric = commitSeek;
  const lyricsPanelTop = playerLayout.panelTop;
  const lyricsPanelHeight = Math.max(1, playerLayout.height - lyricsPanelTop - playerLayout.panelBottom);
  // Mantém os versos superiores visíveis: o scroll já posiciona a linha ativa
  // no foco superior (28% do painel) e não deve recortá-la por uma segunda vez.
  const lyricsClipTop = 0;
  // A geometria não depende da opacidade dos controles. Antes, os botões
  // sumiam depois de 4 s e o viewport das letras mudava de altura, fazendo a
  // cascata recalcular e "bugar". A janela medida continua fixa; só a camada
  // que recorta visualmente as letras acompanha os controles visíveis.
  const lyricsPanelBottom = playerLayout.panelBottom;
  const lyricsClipBottom = lyricsControlsVisible && !isLandscape
    ? Math.max(0, Math.min(lyricsPanelHeight - lyricsClipTop, playerLayout.height - playerLayout.panelBottom - (playerLayout.progressTop - 10 * dpiScale)))
    : 0;
  const lyricsViewActive = isExpanded && lyricsPanelSelected && appState === "active";
  const visualPlaying = playIntent ?? transportCommandIntentRef.current ?? Boolean(status?.playWhenReady || status?.playing);

  // O estado nativo é a autoridade do relógio. O override otimista permanece
  // até o Media3 chegar perto do ponto solicitado ou até o timer expirar.
  useEffect(() => {
    if (seekCommitTime === null) return undefined;
    const liveTime = status?.currentTime;
    if (Number.isFinite(liveTime) && Math.abs((liveTime ?? 0) - seekCommitTime) <= 0.45) {
      if (seekCommitTimerRef.current !== null) clearTimeout(seekCommitTimerRef.current);
      seekCommitTimerRef.current = null;
      setSeekCommitTime(null);
    }
    return undefined;
  }, [seekCommitTime, status?.currentTime]);

  const revealLyricsControls = useCallback(() => {
    setLyricsControlsVisible(true);
    if (lyricsControlTouchActiveRef.current) return;
    if (lyricsControlsTimerRef.current) clearTimeout(lyricsControlsTimerRef.current);
    lyricsControlsTimerRef.current = setTimeout(() => {
      setLyricsControlsVisible(false);
      lyricsControlsTimerRef.current = null;
    }, 4000);
  }, []);

  const beginLyricsControlTouch = useCallback(() => {
    lyricsControlTouchActiveRef.current = true;
    setLyricsControlsVisible(true);
    if (lyricsControlsTimerRef.current) clearTimeout(lyricsControlsTimerRef.current);
    lyricsControlsTimerRef.current = null;
  }, []);

  const endLyricsControlTouch = useCallback(() => {
    lyricsControlTouchActiveRef.current = false;
    revealLyricsControls();
  }, [revealLyricsControls]);

  useEffect(() => {
    if (!lyricsViewActive) {
      lyricsControlTouchActiveRef.current = false;
      if (lyricsControlsTimerRef.current) clearTimeout(lyricsControlsTimerRef.current);
      lyricsControlsTimerRef.current = null;
      setLyricsControlsVisible(true);
      return undefined;
    }
    revealLyricsControls();
    return () => {
      if (lyricsControlsTimerRef.current) clearTimeout(lyricsControlsTimerRef.current);
      lyricsControlsTimerRef.current = null;
    };
  }, [lyricsViewActive, revealLyricsControls]);

  useEffect(() => {
    Animated.timing(lyricsControlsOpacity, {
      toValue: lyricsControlsVisible ? 1 : 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [lyricsControlsOpacity, lyricsControlsVisible]);

  useEffect(() => {
    if (!lyricsViewActive) return undefined;
    const tag = "one-player-lyrics";
    let disposed = false;
    void activateKeepAwakeAsync(tag).then(() => {
      if (disposed) return deactivateKeepAwake(tag);
      return undefined;
    }).catch((error: unknown) => {
      console.warn("Could not keep the screen awake while lyrics are visible:", error);
    });
    return () => {
      disposed = true;
      void deactivateKeepAwake(tag).catch((error: unknown) => {
        console.warn("Could not release the lyrics screen-awake lock:", error);
      });
    };
  }, [lyricsViewActive]);

  useEffect(() => {
    Animated.spring(playerListReveal, { toValue: activeListMode ? 1 : 0, useNativeDriver: true, speed: 18, bounciness: 4 }).start();
  }, [activeListMode, playerListReveal]);
  useEffect(() => {
    Animated.timing(primaryControlsOpacity, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [primaryControlsOpacity]);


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
    setPlayerListMode(null);
    setLandscapePanel("lyrics");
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
    // "Tentar novamente" ignora o cache: o usuário pediu uma nova consulta.
    const bypassCache = lyricsReloadAttempt > 0 && lyricsRetryTrackIdRef.current === lyricsTrackId;
    void loadLyricsForTrack(lyricsTrack, { bypassCache })
      .then((result) => {
        if (cancelled || requestId !== lyricsRequestId.current) return;
        setLyrics(result);
        setLyricsError(result ? null : "O LRCLIB não encontrou letras para esta faixa.");
        const queue = selectedFolderRef.current?.tracks ?? tracksRef.current;
        const currentIndex = queue.findIndex((item) => item.id === lyricsTrackId);
        const nextTrack = currentIndex >= 0 && queue.length > 1 ? queue[(currentIndex + 1) % queue.length] : null;
        if (nextTrack) {
          const nextLyricsTrack = { title: nextTrack.title, artist: nextTrack.artist, album: nextTrack.album, duration: nextTrack.duration };
          setTimeout(() => { void loadLyricsForTrack(nextLyricsTrack).catch(() => undefined); }, 0);
        }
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
  }, [lyricsTrack, lyricsReloadAttempt, lyricsTrackId]);

  useEffect(() => {
    // Only portrait panels morph the cover; landscape keeps the artwork on the left.
    panelProgress.value = withTiming(panelMode ? 1 : 0, { duration: 320, easing: ReanimatedEasing.out(ReanimatedEasing.cubic) });
    Animated.parallel([
      Animated.timing(lyricsReveal, {
        toValue: lyricsPanelSelected ? 1 : 0,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(panelReveal, {
        toValue: panelUiVisible ? 1 : 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [lyricsPanelSelected, lyricsReveal, panelMode, panelProgress, panelReveal, panelUiVisible]);

  const progressControl = (
    <>
      <View style={styles.progressToolbar}>
        <View {...seekResponder.panHandlers} style={styles.progressTrackWrap} accessibilityRole="adjustable" accessibilityLabel="Tempo da música">
          <View onLayout={(event) => { progressWidth.current = Math.max(1, event.nativeEvent.layout.width); }} style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPercent}%`, backgroundColor: wallpaperTheme.accentText }]} />
            <View pointerEvents="none" style={[styles.progressThumb, seekActive && styles.progressThumbActive, { left: `${progressPercent}%`, backgroundColor: wallpaperTheme.accentText }]} />
          </View>
        </View>
      </View>
      <View pointerEvents="none" style={[styles.timeRow, styles.timeRowAligned]}>
        <DpiScaledText style={[styles.timeText, { color: wallpaperTheme.accentText }]}>{formatTime(displayedCurrentTime)}</DpiScaledText>
        <DpiScaledText style={[styles.timeText, { color: wallpaperTheme.accentText }]}>-{formatTime(remainingTime)}</DpiScaledText>
      </View>
    </>
  );

  return (
    <DpiScaleContext.Provider value={dpiScale}>
    <View
      style={styles.appRoot}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setPlayerFrame((current) => current && Math.abs(current.width - width) < 0.5 && Math.abs(current.height - height) < 0.5 ? current : { width, height });
      }}
    >
      {appWallpaper && <AppWallpaperLayer wallpaper={appWallpaper} onError={handleWallpaperRenderError} />}
      <ScreenContainer edges={["bottom"]} containerClassName={appWallpaper ? "bg-transparent" : "bg-black"}>
        <View style={[styles.screen, appWallpaper && { backgroundColor: "transparent" }, isLandscape && styles.screenLandscape]}>
          {(settingsOpen || searchOpen) && (
            <Pressable
              style={[StyleSheet.absoluteFillObject, { zIndex: 4 }]}
              onPress={() => { setSettingsOpen(false); setSearchOpen(false); setSearchQuery(""); }}
              accessibilityRole="button"
              accessibilityLabel="Fechar configurações"
            />
          )}
          <View style={[styles.header, { justifyContent: "flex-end", height: 76 + insets.top, paddingTop: insets.top, zIndex: 5, elevation: 5 }]}>
          <View style={styles.headerActions}>
            {!searchOpen && <Animated.View
              style={{
                width: 42,
                opacity: searchReveal.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
              }}
            >
              <Pressable onPress={() => setSettingsOpen((open) => !open)} style={({ pressed }) => [styles.settingsButton, { width: 42 * layoutScale, height: 42 * layoutScale, backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder, borderRadius: 13 }, pressed && { opacity: 0.65 }]} hitSlop={8} accessibilityRole="button" accessibilityLabel="Configurações">
                <DpiScaledIcon name="settings" size={20} color={wallpaperTheme.accentText} />
              </Pressable>
            </Animated.View>}
            {searchOpen ? (
              <Animated.View style={[styles.searchBox, { width: searchWidth, height: searchBoxHeight, backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder, opacity: searchReveal, transform: [{ translateX: searchReveal.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }, { scaleX: searchReveal.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }) }] }]}>
                <Pressable onPress={() => { setSearchOpen(false); setSettingsOpen(false); setSearchQuery(""); }} hitSlop={8} accessibilityRole="button" accessibilityLabel="Fechar pesquisa">
                  <DpiScaledIcon name="search" size={19} color={wallpaperTheme.accentText} />
                </Pressable>
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  style={[styles.searchInput, { fontSize: 14 * dpiScale, lineHeight: 18 * dpiScale, backgroundColor: "transparent" }]}
                  underlineColorAndroid="transparent"
                  selectionColor={wallpaperTheme.accentText}
                  keyboardAppearance="dark"
                  accessibilityLabel="Pesquisar músicas"
                  returnKeyType="search"
                />
              </Animated.View>
            ) : (
                              <Pressable onPress={() => { setSettingsOpen(false); setSearchOpen((open) => !open); }} style={({ pressed }) => [styles.searchButton, { width: 42 * layoutScale, height: 42 * layoutScale, backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }, pressed && { opacity: 0.65 }]} hitSlop={8} accessibilityRole="button" accessibilityLabel="Abrir pesquisa">
                <DpiScaledIcon name="search" size={21} color={wallpaperTheme.accentText} />

              </Pressable>
            )}
                      </View>
        </View>
        <PlayerSettingsPopover
          visible={settingsOpen && !searchOpen}
          width={Math.max(120, Math.min(310, layoutWidth - insets.left - insets.right - 24))}
          version={Constants.expoConfig?.version ?? "1.0.0"}
          accentColor={wallpaperTheme.accentText}
          accentBorder={wallpaperTheme.accentBorder}
          wallpaperType={appWallpaper?.type ?? null}
          onPickWallpaper={pickAppWallpaper}
          onRemoveWallpaper={removeAppWallpaper}
          onOpenTerms={() => { setSettingsOpen(false); setLegalDocumentOpen("terms"); }}
          onOpenPrivacy={() => { setSettingsOpen(false); setLegalDocumentOpen("privacy"); }}
          dpiScale={dpiScale}
        />
        <LegalDocumentModal visible={legalDocumentOpen !== null} documentType={legalDocumentOpen ?? "terms"} accentBorder={wallpaperTheme.accentBorder} dpiScale={dpiScale} onClose={() => setLegalDocumentOpen(null)} />
        <FolderSelectionSheet
          visible={Boolean(selectionFolder)}
          title={selectionFolder?.title ?? ""}
          tracks={(selectionFolder?.tracks ?? []).map((track) => ({ id: track.id, title: track.title, artist: track.artist, coverUri: track.coverUri ?? null }))}
          mode={selectionFolder?.id === "trash" ? "trash" : "library"}
          accentColor={wallpaperTheme.accentText}
          accentSurface={wallpaperTheme.accentSurface}
          accentBorder={wallpaperTheme.accentBorder}
          dpiScale={dpiScale}
          onClose={() => setSelectionFolder(null)}
          onFavorite={favoriteSelection}
          onDeleteFolder={trashSelection}
          onRestore={restoreSelection}
          onDeletePermanently={deleteTrashSelection}
        />
        {loading ? <ActivityIndicator color="#fff" style={styles.loader} /> : visibleTracks.length === 0 ? (
          <ScrollView
            contentContainerStyle={styles.emptyRefresh}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshLibrary(true)} tintColor={wallpaperTheme.accentText} colors={[wallpaperTheme.accentText]} />}
          >
            <View style={styles.empty}><DpiScaledText style={styles.emptyTitle}>{searchQuery.trim() ? "Nenhuma música encontrada" : "Nada por aqui"}</DpiScaledText>{searchQuery.trim() ? <Pressable onPress={() => setSearchQuery("")} accessibilityRole="button" accessibilityLabel="Limpar pesquisa"><DpiScaledText style={[styles.emptyTitle, { color: wallpaperTheme.accentText, fontSize: 14 }]}>Limpar pesquisa</DpiScaledText></Pressable> : null}</View>
          </ScrollView>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.libraryScroll}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshLibrary(true)} tintColor={wallpaperTheme.accentText} colors={[wallpaperTheme.accentText]} />}
          >
            <DpiScaledText style={[styles.libraryEyebrow, { fontSize: 11, letterSpacing: 1.6, paddingHorizontal: 22 * layoutScale }]}>SUA BIBLIOTECA</DpiScaledText>
            <DpiScaledText style={[styles.libraryGroupTitle, { fontSize: 18, paddingHorizontal: 22 * layoutScale, marginTop: 18 * layoutScale }]}>Músicas</DpiScaledText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.folderRail, { gap: 14 * layoutScale, paddingHorizontal: 22 * layoutScale, paddingTop: 20 * layoutScale, paddingBottom: 28 * layoutScale }]}>
              {folders.filter((folder) => folder.id === "all").map((folder) => <TrackFolderCard key={folder.id} folder={folder} accent={wallpaperTheme.accentText} cardWidth={folderCardWidth} onPress={() => { setSelectedFolder(folder); selectedFolderRef.current = folder; if (folder.tracks[0]) void playTrack(folder.tracks[0], { openPlayer: false }); }} onLongPress={() => setSelectionFolder(folder)} />)}
            </ScrollView>
            <DpiScaledText style={[styles.libraryGroupTitle, { fontSize: 18, paddingHorizontal: 22 * layoutScale, marginTop: 18 * layoutScale }]}>Playlists</DpiScaledText>
            <View style={[styles.playlistGroups, { paddingHorizontal: 22 * layoutScale, paddingTop: 20 * layoutScale, paddingBottom: 8 * layoutScale, gap: 18 * layoutScale }]}>
              {playlistGroups.map((group, groupIndex) => (
                <View key={`playlist-group-${groupIndex}`} style={styles.playlistGroup}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.playlistGrid, { gap: 8 * layoutScale }]}>
                    {group.map((folder) => <TrackFolderCard key={folder.id} folder={folder} accent={wallpaperTheme.accentText} cardWidth={playlistCardWidth} onPress={() => { setSelectedFolder(folder); selectedFolderRef.current = folder; if (folder.tracks[0]) void playTrack(folder.tracks[0], { openPlayer: false }); }} onLongPress={() => setSelectionFolder(folder)} />)}
                  </ScrollView>
                </View>
              ))}
            </View>
            <DpiScaledText style={[styles.libraryGroupTitle, { fontSize: 18, paddingHorizontal: 22 * layoutScale, marginTop: 18 * layoutScale }]}>Favoritas</DpiScaledText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.folderRail, { gap: 14 * layoutScale, paddingHorizontal: 22 * layoutScale, paddingTop: 20 * layoutScale, paddingBottom: 28 * layoutScale }]}>
              {folders.filter((folder) => folder.id === "favorites").map((folder) => <TrackFolderCard key={folder.id} folder={folder} accent={wallpaperTheme.accentText} cardWidth={folderCardWidth} onPress={() => { setSelectedFolder(folder); selectedFolderRef.current = folder; if (folder.tracks[0]) void playTrack(folder.tracks[0], { openPlayer: false }); }} onLongPress={() => setSelectionFolder(folder)} />)}

            </ScrollView>
          </ScrollView>
        )}
      </View>
    </ScreenContainer>
      {activeTrack && <ReanimatedAnimated.View {...miniPlayerResponder.panHandlers} style={[styles.miniPlayerBar, { backgroundColor: "transparent", elevation: 0, shadowOpacity: 0, height: playerLayout.miniPlayerHeight, bottom: insets.bottom, left: 0, right: 0, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]}>
        <Pressable onPress={openPlayer} style={styles.miniPlayerTouch} accessibilityRole="button" accessibilityLabel={`Abrir player: ${miniTrack?.title ?? activeTrack.title}`}>
          <View pointerEvents="none" style={styles.miniPlayerCoverSlot} />
          <ReanimatedAnimated.View style={[styles.miniPlayerInfo, miniPlayerContentAnimatedStyle]}>
            <DpiScaledText numberOfLines={1} style={styles.miniPlayerTitle}>{miniTrack?.title ?? activeTrack.title}</DpiScaledText>
            <DpiScaledText numberOfLines={1} style={styles.miniPlayerArtist}>{miniTrack?.artist ?? activeTrack.artist}</DpiScaledText>
          </ReanimatedAnimated.View>
          <ReanimatedAnimated.View style={miniPlayerContentAnimatedStyle}>
            <Pressable onPress={(event) => { event.stopPropagation(); togglePlayRef.current(); }} hitSlop={8} style={styles.miniPlayerPlay} accessibilityRole="button" accessibilityLabel={visualPlaying ? "Pausar" : "Reproduzir"}>
              <PlayPauseGlyph playing={visualPlaying} size={34} />
            </Pressable>
          </ReanimatedAnimated.View>
        </Pressable>
      </ReanimatedAnimated.View>}
      {activeTrack && <View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, styles.playerLayer, { elevation: 0, shadowOpacity: 0 }]}
        onTouchStart={(event) => { touchStartYRef.current = event.nativeEvent.pageY; }}
        {...playerVerticalResponder.panHandlers}
      >
        <ReanimatedAnimated.View onTouchStart={showLandscapeControls} onTouchEnd={scheduleLandscapeControlsHide} pointerEvents={isExpanded ? "auto" : "none"} accessibilityViewIsModal={isExpanded} style={[styles.playerScreen, { height: playerLayout.height, backgroundColor: "#000" }, playerSheetAnimatedStyle]}>
          {Platform.OS === "android" ? (
            <SpicyDynamicBackground
              style={StyleSheet.absoluteFillObject}
              coverUri={displayTrack.coverUri ?? APP_LOGO_URI}
              isPlaying={visualPlaying}
              animationEnabled={isExpanded && appState === "active" && !playerDragActive}
            />
          ) : (
            <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFillObject}>
              <Defs>
                <SvgLinearGradient id="one-player-gradient" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0%" stopColor="#292929" />
                  <Stop offset="55%" stopColor="#171717" />
                  <Stop offset="100%" stopColor="#080808" />
                </SvgLinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#one-player-gradient)" />
            </Svg>
          )}
          {isExpanded && (
            <View
              pointerEvents="none"
              accessibilityElementsHidden
              style={{ position: "absolute", top: Math.max(8, insets.top + 4), left: (layoutWidth - PLAYER_DRAG_HANDLE_WIDTH) / 2, width: PLAYER_DRAG_HANDLE_WIDTH, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.58)", zIndex: 12 }}
            />
          )}
          <Animated.View pointerEvents={panelUiVisible ? "auto" : "none"} style={[styles.playerPanelHeaderBar, { opacity: panelMode ? 1 : panelReveal, top: playerLayout.headerTop, height: playerLayout.headerHeight, left: isLandscape ? Math.max(insets.left, desktopPanelLeft - 36 * playerLayout.uiScale) : desktopPanelLeft, right: desktopPanelRight, flexDirection: "row", alignItems: "center", justifyContent: isLandscape ? "space-between" : "flex-start", gap: isLandscape ? 10 : 6 }]}>
            {!isLandscape && <View style={[styles.playerPanelHeaderCoverSlot, { height: playerLayout.headerHeight }]} />}
            {!isLandscape && <View style={styles.playerPanelHeaderText}>
                  <DpiScaledText numberOfLines={1} style={styles.playerPanelHeaderTitle}>{displayTrack.title}</DpiScaledText>
                  <DpiScaledText numberOfLines={1} style={styles.playerPanelHeaderArtist}>{displayTrack.artist}</DpiScaledText>
            </View>}
            <View style={[styles.playerPanelHeaderActions, isLandscape && { flex: 1, minWidth: 0, justifyContent: "space-between", gap: 10 }]}>
              {isLandscape ? (
                <>
                  {/* Paisagem: letras/playlist são escolhidas pelos botões da
                      coluna esquerda; aqui fica só a faixa da faixa atual e as
                      ações, com respiro entre elas. */}
                  <Image source={activeCover} style={{ width: 38, height: 38, marginLeft: 54 * playerLayout.uiScale, borderRadius: 9, backgroundColor: "rgba(255,255,255,0.12)" }} resizeMode="cover" resizeMethod="scale" fadeDuration={0} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <DpiScaledText numberOfLines={1} style={{ color: "#fff", fontSize: 14, fontWeight: "800" }}>{activeTrack.title}</DpiScaledText>
                    <DpiScaledText numberOfLines={1} style={{ color: "rgba(255,255,255,0.62)", fontSize: 11, marginTop: 2 }}>{activeTrack.artist}</DpiScaledText>
                  </View>
                </>
              ) : (
                <>
                  <Pressable onPress={() => setPlayMode(cyclePlaybackMode)} hitSlop={8} accessibilityRole="button" accessibilityLabel={getPlaybackModeLabel(playMode)} accessibilityState={{ selected: playMode !== "off" }} style={styles.playerPanelHeaderButton}>
                    <View style={styles.repeatIcon}>
                      <DpiScaledIcon name="repeat" size={19} color={playMode === "off" ? "#fff" : wallpaperTheme.accentText} />
                      {playMode === "repeat" && <DpiScaledText style={[styles.repeatOneBadge, { color: wallpaperTheme.accentText }]}>1</DpiScaledText>}
                    </View>
                  </Pressable>
                  <Pressable onPress={() => toggleFavorite(activeTrack)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Favoritar faixa" style={styles.playerPanelHeaderButton}>
                    <DpiScaledIcon name={favoriteTrackIds.includes(activeTrack.id) ? "star" : "star-border"} size={19} color="#fff" />
                  </Pressable>
                  <Pressable onPress={() => setActionTrack(activeTrack)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Mais opções da faixa" style={styles.playerPanelHeaderButton}>
                    <DpiScaledIcon name="more-vert" size={19} color="#fff" />
                  </Pressable>
                  <Pressable onPress={() => { setShowLyrics(false); setPlayerListMode(null); }} hitSlop={8} accessibilityRole="button" accessibilityLabel="Voltar para o player" style={styles.playerPanelHeaderButton}>
                    <DpiScaledIcon name="keyboard-arrow-down" size={21} color="#fff" />
                  </Pressable>
                </>
              )}
            </View>
          </Animated.View>
          {!panelMode && !isLandscape && <View style={[styles.playerMetaBlock, { top: playerLayout.metaTop, left: playerLayout.progressTrackLeft, width: Math.max(1, playerLayout.cover.size - (playerLayout.progressTrackLeft - playerLayout.cover.x)), alignItems: "flex-start", zIndex: 4 }]}>
            <View style={[styles.playerMeta, { width: "100%", minWidth: 0, overflow: "hidden", alignItems: "stretch" }]}>
              <View style={styles.portraitMetadataTitleRow}>
                <MarqueeTitle key={`portrait-${displayTrack.id}-${playerLayout.cover.size}`} text={displayTrack.title} width={Math.max(1, playerLayout.cover.size - (playerLayout.progressTrackLeft - playerLayout.cover.x) - 92 * dpiScale)} color="#fff" fontSize={18} lineHeight={22} dpiScale={dpiScale} align="left" />
                <View style={[styles.playerTrailingActions, styles.portraitMetadataActions]}>
                  <Pressable onPress={() => toggleFavorite(displayTrack)} style={({ pressed }) => [styles.playerUtilityButton, { width: 40 * dpiScale, height: 42 * dpiScale }, pressed && styles.playerBottomActionPressed]} accessibilityRole="button" accessibilityLabel={favoriteTrackIds.includes(displayTrack.id) ? "Remover dos favoritos" : "Adicionar aos favoritos"} accessibilityState={{ selected: favoriteTrackIds.includes(displayTrack.id) }}>
                    <DpiScaledIcon name={favoriteTrackIds.includes(displayTrack.id) ? "star" : "star-border"} size={25} color="#fff" />
                  </Pressable>
                  <Pressable onPress={() => setActionTrack(displayTrack)} style={({ pressed }) => [styles.playerUtilityButton, { width: 40 * dpiScale, height: 42 * dpiScale }, pressed && styles.playerBottomActionPressed]} accessibilityRole="button" accessibilityLabel="Mais opções da faixa">
                    <DpiScaledIcon name="more-vert" size={25} color="#fff" style={{ transform: [{ translateX: 6 * dpiScale }] }} />
                  </Pressable>
                </View>
              </View>
              <DpiScaledText numberOfLines={1} ellipsizeMode="tail" style={[styles.playerArtist, { width: "100%", flexShrink: 1, minWidth: 0, textAlign: "left" }]}>{displayTrack.artist}</DpiScaledText>
            </View>

            {infoExpanded && <View style={styles.playerInfoCard}><DpiScaledText style={styles.infoEyebrow}>INFORMAÇÕES</DpiScaledText><DpiScaledText style={styles.infoTitle}>{displayTrack.title}</DpiScaledText><DpiScaledText style={styles.infoArtist}>{displayTrack.artist}</DpiScaledText></View>}
          </View>}

          {!isLandscape && <Animated.View onTouchStart={beginLyricsControlTouch} onTouchEnd={endLyricsControlTouch} onTouchCancel={endLyricsControlTouch} style={[styles.progressArea, { opacity: panelMode ? lyricsControlsOpacity : 1, position: "absolute", top: playerLayout.progressTop, left: playerColumnLeft, width: playerColumnWidth, right: undefined, paddingHorizontal: 24, transform: [], zIndex: 6 }]}>
            {progressControl}
          </Animated.View>}
          {!isLandscape && <Animated.View onTouchStart={beginLyricsControlTouch} onTouchEnd={endLyricsControlTouch} onTouchCancel={endLyricsControlTouch} style={[styles.playerControlRow, { opacity: panelMode ? lyricsControlsOpacity : 1, zIndex: 6, top: playerLayout.transportTop, left: playerColumnLeft, right: playerLayout.contentRight, gap: 44, transform: [{ scale: dpiScale }] }]} accessibilityLabel="Controles de reprodução">
            <Pressable onPress={() => skipRef.current(-1, false)} style={({ pressed }) => [styles.playerTransportButton, pressed && styles.appleTransportPressed]} accessibilityRole="button" accessibilityLabel="Faixa anterior"><TransportGlyph direction="previous" scale={1} /></Pressable>
            <Pressable onPress={() => togglePlayRef.current()} style={({ pressed }) => [styles.playerCenterPlayButton, pressed && styles.appleTransportPressed]} accessibilityRole="button" accessibilityLabel={visualPlaying ? "Pausar música" : "Reproduzir música"}>
              <PlayPauseGlyph playing={visualPlaying} size={48} />
            </Pressable>
            <Pressable onPress={() => skipRef.current(1, false)} style={({ pressed }) => [styles.playerTransportButton, pressed && styles.appleTransportPressed]} accessibilityRole="button" accessibilityLabel="Próxima faixa"><TransportGlyph direction="next" scale={1} /></Pressable>
          </Animated.View>}
          {!isLandscape && <Animated.View onTouchStart={beginLyricsControlTouch} onTouchEnd={endLyricsControlTouch} onTouchCancel={endLyricsControlTouch} style={[styles.volumeControlArea, { opacity: panelMode ? lyricsControlsOpacity : 1, zIndex: 6, top: playerLayout.volumeTop, left: playerColumnLeft, right: playerLayout.contentRight, transform: [{ scale: dpiScale }] }]}><VolumeSlider value={volume} onChange={applyVolume} /></Animated.View>}
          {(
            <Animated.View pointerEvents={isLandscape && !landscapeControlsVisible ? "none" : "auto"} onTouchStart={isLandscape ? showLandscapeControls : beginLyricsControlTouch} onTouchEnd={isLandscape ? scheduleLandscapeControlsHide : endLyricsControlTouch} onTouchCancel={isLandscape ? scheduleLandscapeControlsHide : endLyricsControlTouch} style={{ opacity: isLandscape ? (landscapeControlsVisible ? 1 : 0) : panelMode ? lyricsControlsOpacity : 1, position: "absolute", top: playerLayout.bottomActionsTop, left: isLandscape ? playerLayout.cover.x : bottomActionRowLeft, right: undefined, width: isLandscape ? playerLayout.cover.size : bottomActionRowWidth, height: isLandscape ? 48 * playerLayout.uiScale : 52, paddingHorizontal: 0, flexDirection: "row", alignItems: "center", justifyContent: isLandscape ? "center" : "space-between", gap: isLandscape ? 4 * playerLayout.uiScale : 0, transform: isLandscape ? [] : [{ scale: dpiScale }], zIndex: 8 }}>
              <Pressable
                onPress={() => selectPlayerPanel("lyrics")}
                style={({ pressed }) => [styles.playerBottomAction, isLandscape && { width: 42 * playerLayout.uiScale, height: 42 * playerLayout.uiScale, minHeight: 42 * playerLayout.uiScale }, pressed && styles.playerBottomActionPressed]}
                accessibilityRole="button"
                accessibilityLabel="Acessar letras"
                accessibilityState={{ selected: lyricsPanelSelected }}
              >
                <LyricsGlyph size={23 * (isLandscape ? playerLayout.uiScale : 1)} color={lyricsPanelSelected ? wallpaperTheme.accentText : "#fff"} />
              </Pressable>
              {isLandscape ? (
                <>
                  <Pressable onPress={showAudioOutputOptions} style={({ pressed }) => [styles.playerBottomAction, { width: 42 * playerLayout.uiScale, height: 42 * playerLayout.uiScale, minHeight: 42 * playerLayout.uiScale }, pressed && styles.playerBottomActionPressed]} accessibilityRole="button" accessibilityLabel="Opções de saída de áudio" accessibilityHint="Abre o seletor de saída de mídia do Android."><DpiScaledIcon name="cast" size={22} color="#fff" /></Pressable>
                  <Pressable onPress={() => selectPlayerPanel("playlist")} style={({ pressed }) => [styles.playerBottomAction, { width: 42 * playerLayout.uiScale, height: 42 * playerLayout.uiScale, minHeight: 42 * playerLayout.uiScale }, pressed && styles.playerBottomActionPressed]} accessibilityRole="button" accessibilityLabel="Acessar playlist" accessibilityState={{ selected: activeListMode === "playlist" }}><QueueGlyph color={activeListMode === "playlist" ? wallpaperTheme.accentText : "#fff"} size={22 * playerLayout.uiScale} /></Pressable>
                  <Pressable onPress={() => setPlayMode(cyclePlaybackMode)} style={({ pressed }) => [styles.playerBottomAction, { width: 42 * playerLayout.uiScale, height: 42 * playerLayout.uiScale, minHeight: 42 * playerLayout.uiScale }, pressed && styles.playerBottomActionPressed]} accessibilityRole="button" accessibilityLabel={getPlaybackModeLabel(playMode)} accessibilityState={{ selected: playMode !== "off" }}><View style={styles.repeatIcon}><DpiScaledIcon name="repeat" size={20} color={playMode === "off" ? "#fff" : wallpaperTheme.accentText} />{playMode === "repeat" && <DpiScaledText style={[styles.repeatOneBadge, { color: wallpaperTheme.accentText }]}>1</DpiScaledText>}</View></Pressable>
                  <Pressable onPress={() => toggleFavorite(activeTrack)} style={({ pressed }) => [styles.playerBottomAction, { width: 42 * playerLayout.uiScale, height: 42 * playerLayout.uiScale, minHeight: 42 * playerLayout.uiScale }, pressed && styles.playerBottomActionPressed]} accessibilityRole="button" accessibilityLabel={favoriteTrackIds.includes(activeTrack.id) ? "Remover dos favoritos" : "Adicionar aos favoritos"} accessibilityState={{ selected: favoriteTrackIds.includes(activeTrack.id) }}><DpiScaledIcon name={favoriteTrackIds.includes(activeTrack.id) ? "star" : "star-border"} size={21} color="#fff" /></Pressable>
                  <Pressable onPress={() => setActionTrack(activeTrack)} style={({ pressed }) => [styles.playerBottomAction, { width: 42 * playerLayout.uiScale, height: 42 * playerLayout.uiScale, minHeight: 42 * playerLayout.uiScale }, pressed && styles.playerBottomActionPressed]} accessibilityRole="button" accessibilityLabel="Mais opções da faixa"><DpiScaledIcon name="more-vert" size={22} color="#fff" /></Pressable>
                </>
              ) : (
                <>
                  <Pressable onPress={showAudioOutputOptions} style={({ pressed }) => [styles.playerBottomAction, pressed && styles.playerBottomActionPressed]} accessibilityRole="button" accessibilityLabel="Opções de saída de áudio" accessibilityHint="Abre o seletor de saída de mídia do Android."><DpiScaledIcon name="cast" size={22} color="#fff" /></Pressable>
                  <Pressable onPress={() => selectPlayerPanel("playlist")} style={({ pressed }) => [styles.playerBottomAction, pressed && styles.playerBottomActionPressed]} accessibilityRole="button" accessibilityLabel="Acessar playlist" accessibilityState={{ selected: activeListMode === "playlist" }}><QueueGlyph color={activeListMode === "playlist" ? wallpaperTheme.accentText : "#fff"} size={24} /></Pressable>
                </>
              )}
            </Animated.View>
          )}
          {activeListMode && <Animated.View {...lyricsPlaylistSwipeResponder.panHandlers} pointerEvents="auto" style={[styles.playerPanelBody, { overflow: "hidden", top: lyricsPanelTop, bottom: lyricsControlsVisible && !isLandscape ? Math.max(lyricsPanelBottom, playerLayout.height - (playerLayout.progressTop - 10 * dpiScale)) : lyricsPanelBottom, left: desktopPanelLeft, right: desktopPanelRight, zIndex: 3, opacity: playerListReveal, transform: [{ translateY: playerListReveal.interpolate({ inputRange: [0, 1], outputRange: [playerLayout.height * 0.12, 0] }) }] }]}>
            <FlatList
              style={{ flex: 1 }}
              data={activeListMode === "playlist" && selectedFolder && selectedFolder.id !== "trash" && (selectedFolder.id !== "favorites" || selectedFolder.tracks.length > 0) ? selectedFolder.tracks : visibleTracks}
              keyExtractor={(track) => track.id}
              initialNumToRender={8}
              maxToRenderPerBatch={8}
              windowSize={5}
              removeClippedSubviews
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.playerMusicPanel}
              ListHeaderComponent={<View><DpiScaledText style={styles.playerPanelEyebrow}>{activeListMode === "playlist" ? "PLAYLIST" : "MÚSICAS"}</DpiScaledText><DpiScaledText numberOfLines={1} style={styles.playerPanelTitle}>{activeListMode === "playlist" && selectedFolder && selectedFolder.id !== "trash" && (selectedFolder.id !== "favorites" || selectedFolder.tracks.length > 0) ? selectedFolder.title : "Todas as músicas"}</DpiScaledText></View>}
              renderItem={({ item: track }) => <Pressable onPress={() => { void playTrack(track, { openPlayer: false, autoPlay: true }); }} style={({ pressed }) => [styles.playerMusicRow, pressed && styles.playerMusicRowPressed]} accessibilityRole="button" accessibilityLabel={`Tocar ${track.title}`}>
                {track.coverUri ? <Image source={{ uri: track.coverUri }} style={styles.playerMusicThumb} resizeMode="cover" /> : <View style={styles.playerMusicThumbFallback}><DpiScaledIcon name="music-note" size={18} color="#fff" /></View>}
                <View style={styles.playerMusicInfo}><DpiScaledText numberOfLines={1} style={styles.playerMusicTitle}>{track.title}</DpiScaledText><DpiScaledText numberOfLines={1} style={styles.playerMusicArtist}>{track.artist}</DpiScaledText></View>
                {track.id === activeTrack.id && <DpiScaledIcon name="equalizer" size={18} color={wallpaperTheme.accentText} />}
              </Pressable>}
            />
          </Animated.View>}
          <Animated.View {...lyricsPlaylistSwipeResponder.panHandlers} onTouchStart={beginLyricsControlTouch} onTouchEnd={endLyricsControlTouch} onTouchCancel={endLyricsControlTouch} pointerEvents={lyricsViewActive ? "auto" : "none"} style={[styles.playerPanelBody, { top: lyricsPanelTop, bottom: lyricsPanelBottom, left: desktopPanelLeft, right: desktopPanelRight, zIndex: 2, opacity: lyricsViewActive ? 1 : 0 }]}> 
            {lyricsViewActive && <ActiveLyricsPanel
              result={lyrics}
              loading={lyricsLoading}
              error={lyricsError ?? undefined}
              onRetry={retryLyrics}
              accentColor={wallpaperTheme.accentText}
              compact
              dpiScale={dpiScale}
              clipTop={lyricsClipTop}
              clipBottom={lyricsClipBottom}
              stableViewportHeight={lyricsPanelHeight}
              compactInsetLeft={Math.max(0, playerLayout.headerCover.x - desktopPanelLeft)}
              onSeek={seekToLyric}
              onInteraction={revealLyricsControls}
              currentTime={displayedCurrentTime}
            />}
          </Animated.View>
        </ReanimatedAnimated.View>
        {/* One cover travels between the mini player, the player and the Lyrics/Playlist header. */}
        <ReanimatedAnimated.View
          {...coverSwipeResponder.panHandlers}
          onTouchStart={showLandscapeControls}
          onTouchEnd={scheduleLandscapeControlsHide}
          pointerEvents={isExpanded && !panelMode ? "auto" : "none"}
          accessibilityRole="button"
          accessibilityLabel={visualPlaying ? "Pausar música" : "Retomar música"}
          accessibilityHint={isLandscape ? "Deslize para cima ou para baixo para mudar o tempo, para os lados para ajustar o volume; toque à esquerda para voltar faixa e à direita para avançar." : "Arraste para a esquerda para abrir Letras ou para a direita para abrir Playlist."}
          style={[styles.cover, { left: playerLayout.cover.x, top: playerLayout.cover.y, width: playerCoverSize, height: playerCoverSize }, coverMorphAnimatedStyle]}
        >
          <Image source={activeCover} style={styles.coverImage} resizeMode="cover" resizeMethod="scale" fadeDuration={0} />
          {isLandscape && coverGestureOverlay && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.34)" }}>
            {coverGestureOverlay.kind === "seek" ? (
              <DpiScaledText style={{ color: "#fff", fontSize: 22, fontWeight: "800", textShadowColor: "rgba(0,0,0,0.7)", textShadowRadius: 6 }}>{formatTime(coverGestureOverlay.value)}</DpiScaledText>
            ) : (
              <View style={{ alignItems: "center", gap: 6 }}>
                <DpiScaledIcon name={coverGestureOverlay.value <= 0.01 ? "volume-off" : "volume-up"} size={34} color="#fff" />
                <DpiScaledText style={{ color: "#fff", fontSize: 20, fontWeight: "800", textShadowColor: "rgba(0,0,0,0.7)", textShadowRadius: 6 }}>{Math.round(coverGestureOverlay.value * 100)}%</DpiScaledText>
              </View>
            )}
          </View>}
        </ReanimatedAnimated.View>
      </View>}
      {activeTrack && <ReanimatedAnimated.View
        pointerEvents="none"
        style={[styles.miniPlayerCoverOverlay, { backgroundColor: "transparent", elevation: 0, shadowOpacity: 0, left: morphMiniX, top: morphMiniY, width: morphMiniSize, height: morphMiniSize }, miniPlayerCoverOverlayAnimatedStyle]}
      >
        <Image source={activeCover} style={styles.miniPlayerCoverImage} resizeMode="cover" resizeMethod="scale" fadeDuration={0} />
      </ReanimatedAnimated.View>}
      <Modal visible={actionFolder !== null} transparent animationType="fade" onRequestClose={() => setActionFolder(null)}>
        <Pressable style={[styles.actionSheetOverlay, { justifyContent: "center", alignItems: "center", backgroundColor: "rgba(0,0,0,0.48)", paddingHorizontal: 18, paddingVertical: 20 }]} onPress={() => setActionFolder(null)}>
          <Pressable style={[styles.actionSheetTouchTarget, { width: "100%", maxWidth: 460 }]} onPress={(event) => event.stopPropagation()}>
            <View style={[styles.trackActionSheet, { width: "100%", maxHeight: Math.max(180, layoutHeight - insets.top - insets.bottom - 40), alignSelf: "center", borderRadius: 24, borderWidth: 1, borderColor: wallpaperTheme.accentBorder, paddingTop: 18, paddingBottom: 18, backgroundColor: "#101010" }]}>
              {actionFolder && (
                <View style={styles.actionSheetTrack}>
                  <View style={[styles.actionSheetCover, { backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }]}>
                    {actionFolder.tracks[0]?.coverUri
                      ? <Image source={{ uri: actionFolder.tracks[0].coverUri }} style={styles.actionSheetCoverImage} resizeMode="cover" />
                      : <DpiScaledIcon name={actionFolder.icon} size={24} color="#fff" />}
                  </View>
                  <View style={styles.actionSheetTrackInfo}>
                    <DpiScaledText numberOfLines={1} style={styles.actionSheetTitle}>{actionFolder.title}</DpiScaledText>
                    <DpiScaledText numberOfLines={1} style={[styles.actionSheetArtist, { color: wallpaperTheme.accentText }]}>{actionFolder.subtitle}</DpiScaledText>
                  </View>
                </View>
              )}
              <View style={styles.actionSheetActions}>
                <Pressable
                  onPress={() => { if (actionFolder) removeFolderFromLibrary(actionFolder); }}
                  style={({ pressed }) => [styles.actionSheetAction, { backgroundColor: "#111", borderColor: wallpaperTheme.accentBorder }, pressed && { opacity: 0.72 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Excluir a pasta inteira"
                >
                  <DpiScaledIcon name="delete-outline" size={24} color={wallpaperTheme.accentText} />
                  <DpiScaledText style={[styles.actionSheetDeleteText, { color: wallpaperTheme.accentText }]}>Excluir pasta</DpiScaledText>
                </Pressable>
              </View>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
      <Modal visible={actionTrack !== null} transparent animationType="fade" onRequestClose={() => { setActionTrack(null); }}>
        <Pressable style={[styles.actionSheetOverlay, { justifyContent: "center", alignItems: "center", backgroundColor: "rgba(0,0,0,0.48)", paddingHorizontal: 18, paddingVertical: 20 }]} onPress={() => { setActionTrack(null); }}>
          <Pressable style={[styles.actionSheetTouchTarget, { width: "100%", maxWidth: 460 }]} onPress={(event) => event.stopPropagation()}>
            <Animated.View style={[styles.trackActionSheet, { width: "100%", maxHeight: Math.max(180, layoutHeight - insets.top - insets.bottom - 40), alignSelf: "center", opacity: actionSheetEntrance, transform: [{ scale: actionSheetEntrance.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }], paddingTop: 18, paddingBottom: 18, backgroundColor: "#101010", borderColor: wallpaperTheme.accentBorder, borderWidth: 1, borderRadius: 24, overflow: "hidden" }]}>
            <ScrollView style={styles.actionSheetScroll} contentContainerStyle={styles.actionSheetScrollContent} showsVerticalScrollIndicator keyboardShouldPersistTaps="handled">
            {actionTrack && (
              <View style={styles.actionSheetTrack}>
                <View style={[styles.actionSheetCover, { backgroundColor: wallpaperTheme.accentSurface, borderColor: wallpaperTheme.accentBorder }]}>
                  {actionTrack.coverUri ? <Image source={{ uri: actionTrack.coverUri }} style={styles.actionSheetCoverImage} resizeMode="cover" /> : <Logo size={28} />}
                </View>
                <View style={styles.actionSheetTrackInfo}>
                  <DpiScaledText numberOfLines={1} style={styles.actionSheetTitle}>{actionTrack.title}</DpiScaledText>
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
                <DpiScaledIcon name="delete-outline" size={24} color={wallpaperTheme.accentText} />
                <DpiScaledText style={[styles.actionSheetDeleteText, { color: wallpaperTheme.accentText }]}>Excluir</DpiScaledText>
              </Pressable>
              <Pressable
                onPress={() => setSpeedOptionsOpen((open) => !open)}
                style={({ pressed }) => [styles.actionSheetAction, speedOptionsOpen && { backgroundColor: wallpaperTheme.accent }, { borderColor: wallpaperTheme.accentBorder }, pressed && { opacity: 0.72 }]}
                accessibilityRole="button"
                accessibilityLabel="Alterar velocidade de reprodução"
                accessibilityState={{ expanded: speedOptionsOpen }}
              >
                <DpiScaledText style={[styles.actionSheetDeleteText, { color: wallpaperTheme.accentText }]}>{formatPlaybackSpeed(playbackSpeed)}</DpiScaledText>
              </Pressable>
              <Pressable
                onPress={() => actionTrack && toggleFavorite(actionTrack)}
                style={({ pressed }) => [styles.actionSheetAction, { backgroundColor: "#111", borderColor: wallpaperTheme.accentBorder }, pressed && { opacity: 0.72 }]}
                accessibilityRole="button"
                accessibilityLabel={actionTrack && favoriteTrackIds.includes(actionTrack.id) ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                accessibilityState={{ selected: actionTrack ? favoriteTrackIds.includes(actionTrack.id) : false }}
              >
                <DpiScaledIcon name={actionTrack && favoriteTrackIds.includes(actionTrack.id) ? "star" : "star-border"} size={24} color={wallpaperTheme.accentText} />
                <DpiScaledText style={[styles.actionSheetDeleteText, { color: wallpaperTheme.accentText }]}>{actionTrack && favoriteTrackIds.includes(actionTrack.id) ? "Salva" : "Favoritar"}</DpiScaledText>
              </Pressable>
            </View>
            <Pressable
              onPress={() => setInfoExpanded((expanded) => !expanded)}
              style={({ pressed }) => [styles.actionSheetInfoButton, { backgroundColor: "#111", borderColor: wallpaperTheme.accentBorder }, infoExpanded && { backgroundColor: wallpaperTheme.accent }, pressed && { opacity: 0.72 }]}
              accessibilityRole="button"
              accessibilityLabel="Ver informações da faixa"
              accessibilityState={{ expanded: infoExpanded }}
            >
              <DpiScaledIcon name={infoExpanded ? "expand-less" : "info-outline"} size={22} color={wallpaperTheme.accentText} />
              <DpiScaledText style={[styles.actionSheetDeleteText, { color: wallpaperTheme.accentText }]}>Informações</DpiScaledText>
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
            </ScrollView>
            </Animated.View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
    </DpiScaleContext.Provider>
  );
}

const styles = StyleSheet.create({
  coverTouchTarget: { alignSelf: "center" },
  landscapeTopTitle: { flex: 1, marginLeft: 12, color: "rgba(255,255,255,0.78)", fontSize: 14, fontWeight: "700" },
  playerContentRow: { flex: 1, minWidth: 0, position: "relative" },
  playerContentRowLandscape: { flex: 1, flexDirection: "row", alignItems: "stretch", justifyContent: "space-between", gap: 24, paddingHorizontal: 20 },
  playerDetailsColumn: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, minWidth: 0 },
  playerDetailsColumnLandscape: { position: "relative", left: 0, right: 0, top: 0, flex: 1, alignSelf: "stretch", minHeight: 0, maxWidth: 520, justifyContent: "center" },
  screen: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: "#000", overflow: "hidden" }, screenLandscape: { width: "100%", marginLeft: 0, marginRight: 0 }, deviceStatusBanner: { position: "absolute", top: 68, right: 18, zIndex: 20, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 16, backgroundColor: "#202020", borderWidth: 1, borderColor: "#383838" }, deviceStatusText: { color: "#fff", fontSize: 12, fontWeight: "700" }, swipeRowContainer: { position: "relative", overflow: "hidden" }, swipeRow: { flexDirection: "row", alignItems: "center", minWidth: 0 }, trackRowMain: { flex: 1, minWidth: 0 }, moreButton: { width: 48, minHeight: 76, alignItems: "center", justifyContent: "center" }, deleteButton: { minHeight: 44, marginRight: 14, paddingHorizontal: 12, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: "#7d2525" }, deleteButtonText: { color: "#fff", fontSize: 13, fontWeight: "700" }, deleteReveal: { position: "absolute", left: 0, top: 0, bottom: 0, width: 150, alignItems: "flex-end", justifyContent: "center", paddingRight: 22, backgroundColor: "#3a1717" }, header: { width: "100%", minWidth: 0, height: 76, paddingHorizontal: 22, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },   headerActions: { flexDirection: "row", alignItems: "center", gap: 8 }, searchButton: { width: 42, height: 42, borderRadius: 13, borderWidth: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#151515" }, settingsButton: { width: 42, height: 42, borderRadius: 0, borderWidth: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#151515" }, searchBox: { flexGrow: 0, flexShrink: 1, width: 190, maxWidth: "100%", height: 42, paddingHorizontal: 10, borderRadius: 13, borderWidth: 1, backgroundColor: "#151515", flexDirection: "row", alignItems: "center", gap: 7, overflow: "hidden" }, settingsPanel: { marginTop: 10, marginBottom: 4, borderRadius: 14, backgroundColor: "#111", borderWidth: 1, borderColor: "#222", overflow: "hidden" }, settingsRow: { minHeight: 48, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, settingsRowLabel: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }, settingsText: { color: "#ddd", fontSize: 14 }, wallpaperOptions: { paddingHorizontal: 8, paddingBottom: 8 }, wallpaperOption: { minHeight: 48, paddingHorizontal: 8, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 10 }, wallpaperOptionActive: { backgroundColor: "#1d1d1d" }, wallpaperPreview: { width: 30, height: 30, borderRadius: 8, borderWidth: 1, borderColor: "#333" }, wallpaperPreviewAmbient: { backgroundColor: "#251919" }, wallpaperPreviewBlack: { backgroundColor: "#000" }, searchInput: { flex: 1, minWidth: 0, height: "100%", color: "#fff", backgroundColor: "transparent", borderWidth: 0, paddingHorizontal: 0, paddingVertical: 0, fontSize: 15, textAlign: "left", textAlignVertical: "center" }, brand: { flexDirection: "row", alignItems: "center", gap: 10 }, brandName: { color: "#fff", fontSize: 22, fontWeight: "700", letterSpacing: -0.5 },   tabHeading: { flexDirection: "row", gap: 24, paddingHorizontal: 22, paddingBottom: 16 }, heading: { color: "#555", fontSize: 16, fontWeight: "700" }, headingActive: { color: "#fff" }, list: { paddingBottom: 24 }, loader: { marginTop: 80 }, trackRow: { minHeight: 76, paddingHorizontal: 22, paddingVertical: 12, flexDirection: "row", alignItems: "center", borderBottomColor: "#101010", borderBottomWidth: 1, gap: 15 }, trackThumb: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#151515", alignItems: "center", justifyContent: "center", overflow: "hidden" }, trackThumbImage: { width: "100%", height: "100%" }, trackInfo: { flex: 1, minWidth: 0 }, artistLabel: { width: "100%", minWidth: 0, flexShrink: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, artistText: { flex: 1, minWidth: 0 }, artistBitrate: { marginLeft: 8, fontSize: 11, fontWeight: "700", letterSpacing: 0.2 }, trackTitle: { color: "#f5f5f5", fontSize: 15, fontWeight: "700" }, trackArtist: { color: "#777", fontSize: 13, marginTop: 4 }, empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 24 }, emptyTitle: { color: "rgba(255,255,255,0.68)", fontSize: 15, fontWeight: "600" }, emptyRefresh: { flexGrow: 1, minHeight: 420 }, emptyHint: { color: "#555", fontSize: 12, marginTop: 8 }, emptyText: { color: "#777", marginTop: 18, fontSize: 14 }, bottomBar: { position: "absolute", bottom: 0, left: 0, right: 0, height: 82, paddingBottom: 12, backgroundColor: "#000", borderTopColor: "#111", borderTopWidth: 1, flexDirection: "row", justifyContent: "space-around", alignItems: "center" }, bottomItem: { alignItems: "center", gap: 3, minWidth: 110 }, bottomText: { color: "#666", fontSize: 12 }, bottomTextActive: { color: "#fff" },   playerScreen: { position: "absolute", left: 0, right: 0, top: 0, backgroundColor: "#000", overflow: "hidden" },
  appRoot: { flex: 1, width: "100%", minWidth: 0, minHeight: 0, backgroundColor: "#000" },
  playerLayer: { zIndex: 60, elevation: 9 },
  playerMetaBlock: { position: "absolute" }, portraitMetadataTitleRow: { width: "100%", flexDirection: "row", alignItems: "center", minWidth: 0 }, portraitMetadataActions: { flexShrink: 0, gap: 0 },
  playerPanelBody: { position: "absolute", overflow: "visible" },
  playerPanelHeaderBar: { position: "absolute", elevation: 12, flexDirection: "row", alignItems: "center", gap: 6, zIndex: 7 },
  playerPanelHeaderCoverSlot: { width: 56 },
  playerPanelHeaderText: { flex: 1, minWidth: 0 },
  playerPanelHeaderTitle: { color: "#fff", fontSize: 15, fontWeight: "700" },
  playerPanelHeaderArtist: { color: "rgba(255,255,255,0.56)", fontSize: 14, marginTop: 2 },
  playerPanelHeaderActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  playerPanelHeaderButton: { width: 30, height: 30, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.11)" }, playerScreenLandscape: { flexDirection: "row", paddingTop: 8, paddingBottom: 8, paddingHorizontal: 0 }, playerColumn: { flex: 1, minWidth: 0 }, playerColumnLandscape: { flex: 1, width: "100%", maxWidth: 980, minHeight: 0, alignSelf: "center", paddingHorizontal: 16 }, landscapeRail: { flex: 1, flexBasis: 0, minWidth: 0, borderLeftWidth: 1, borderLeftColor: "#171717", paddingLeft: 28, paddingRight: 12, paddingTop: 8, paddingBottom: 0 }, landscapeInfoPanel: { flex: 1, justifyContent: "center" }, landscapeTrackRow: { paddingHorizontal: 8 }, playerTopBar: { height: 48, flexDirection: "row", alignItems: "center", justifyContent: "flex-start" }, playerHandleButton: { width: 64, height: 48, marginLeft: 8, alignItems: "flex-start", justifyContent: "center" }, playerHandle: { gap: 5, paddingLeft: 4 }, playerHandleBarSmall: { width: 13, height: 4, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.82)" }, playerHandleBarLarge: { width: 30, height: 4, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.82)" }, playerStatus: { flexDirection: "row", alignItems: "center", gap: 10 }, playerBattery: { color: "rgba(255,255,255,0.72)", fontSize: 12, fontWeight: "700" }, playerTopBarLandscape: { height: 48 }, closeButton: { height: 40, width: 40, alignItems: "flex-start", justifyContent: "center" }, closeButtonLandscape: { transform: [{ translateY: 0 }] }, infoButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "#111", borderWidth: 1, borderColor: "#2c2c2c" }, infoButtonActive: { backgroundColor: "#242424", borderColor: "#555" }, miniPlayerBar: { position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 50, elevation: 8, backgroundColor: "#111111", borderRadius: 0, borderWidth: 0, borderColor: "transparent" }, miniPlayerTouch: { height: "100%", minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12 }, miniPlayerCoverSlot: { width: 48, height: 48, borderRadius: 8, backgroundColor: "transparent", overflow: "hidden" }, miniPlayerCoverOverlay: { position: "absolute", zIndex: 70, elevation: 12, borderRadius: 8, backgroundColor: "#1d1d1d", overflow: "hidden" }, miniPlayerCoverImage: { width: "100%", height: "100%" }, miniPlayerCoverFallback: { width: 50, height: 50, borderRadius: 11, backgroundColor: "#252525", alignItems: "center", justifyContent: "center" }, miniPlayerInfo: { flex: 1, minWidth: 0 }, miniPlayerTitle: { color: "#fff", fontSize: 14, fontWeight: "700" }, miniPlayerArtist: { color: "#888", fontSize: 12, marginTop: 3 }, miniPlayerPlay: { width: 44, height: 44, alignItems: "center", justifyContent: "center" }, appleTransportRow: { position: "absolute", height: 64, paddingHorizontal: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 24 }, appleTransportButton: { width: 52, height: 64, alignItems: "center", justifyContent: "center" }, applePlayButton: { width: 64, height: 64, alignItems: "center", justifyContent: "center" }, appleTransportPressed: { opacity: 0.52, transform: [{ scale: 0.92 }] }, cover: { position: "absolute", borderRadius: 20, backgroundColor: "#151515", overflow: "hidden", zIndex: 8 }, coverImage: { width: "100%", height: "100%" }, coverLandscape: { width: 220, height: 220, borderRadius: 22, marginTop: 0 }, playerMetaRow: { marginTop: 0, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }, playerMeta: { flex: 1 }, playerMetaRowLandscape: { marginTop: 0, paddingHorizontal: 0, gap: 10 }, playerTitleLine: { width: "100%", flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 }, playerTitle: { flex: 1, minWidth: 0, color: "#fff", fontSize: 18, fontWeight: "800" }, playerArtist: { color: "#777", fontSize: 15, marginTop: 8 }, playerMetaActions: { flexDirection: "row", alignItems: "center", gap: 12 }, playerMetaAction: { width: 42, height: 42, borderRadius: 21, borderWidth: 0, borderColor: "transparent", alignItems: "center", justifyContent: "center" }, instagramButton: { width: 42, height: 42, alignItems: "center", justifyContent: "center" }, progressArea: { paddingHorizontal: 24 }, progressAreaLandscape: { marginTop: 12, paddingHorizontal: 0, width: "100%" }, timeRowLandscape: { marginTop: 5, paddingHorizontal: 2, alignItems: "center" }, timeTextLandscape: { minWidth: 44, fontSize: 12, fontVariant: ["tabular-nums"] }, primaryControlsLandscape: { marginTop: 0, width: "100%", alignSelf: "stretch", gap: 24 }, progressToolbar: { height: 33, flexDirection: "row", alignItems: "center", gap: 8 }, progressModeButton: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" }, progressTrackWrap: { flex: 1, height: 33, justifyContent: "center" }, progressTrack: { height: 6, borderRadius: 3, backgroundColor: "#383838", overflow: "hidden" }, progressFill: { height: 6, borderRadius: 3, backgroundColor: "#fff" }, progressThumb: { position: "absolute", top: -1.5, marginLeft: -4.5, width: 9, height: 9, borderRadius: 5, backgroundColor: "#fff" }, progressThumbActive: { transform: [{ scale: 1.35 }] }, timeRow: { flexDirection: "row", justifyContent: "space-between", marginTop: -6 }, timeRowAligned: { marginLeft: 0, marginRight: 0 }, timeText: { color: "#777", fontSize: 11, fontWeight: "700", fontVariant: ["tabular-nums"] }, infoEyebrow: { color: "#666", fontSize: 10, letterSpacing: 1.2, fontWeight: "700" }, infoTitle: { color: "#fff", fontSize: 17, fontWeight: "700", marginTop: 8 }, infoArtist: { color: "#888", fontSize: 14, marginTop: 5 }, infoMetaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 14 }, infoMetaLabel: { color: "#666", fontSize: 12 },   infoMetaValue: { color: "#aaa", fontSize: 12 }, controlsLandscape: { marginTop: 14, paddingHorizontal: 4, paddingBottom: 0, justifyContent: "space-around" }, portraitQueue: { flex: 1, minHeight: 0, marginTop: 12 }, playerBottomActions: { position: "absolute", height: 52, paddingHorizontal: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 16 }, playerBottomAction: { flex: 0, width: 42, height: 42, minHeight: 42, padding: 0, borderRadius: 12, borderWidth: 0, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" }, lyricsIconSquare: { width: 34, height: 34, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.38)", alignItems: "center", justifyContent: "center" }, audioRouteStatus: { width: 28, height: 42, alignItems: "center", justifyContent: "center" }, playerBottomActionPressed: { opacity: 0.58 },
  permissionBackdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: 26, backgroundColor: "rgba(0,0,0,0.72)" },
  permissionCard: { width: "100%", maxWidth: 380, padding: 20, borderRadius: 20, borderWidth: 1, backgroundColor: "#141414", gap: 10 },
  permissionHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  permissionTitle: { flex: 1, color: "#fff", fontSize: 16, fontWeight: "800", lineHeight: 21 },
  permissionBody: { color: "rgba(255,255,255,0.74)", fontSize: 13, lineHeight: 19 },
  permissionHint: { color: "rgba(255,255,255,0.5)", fontSize: 12, lineHeight: 17 },
  permissionActions: { flexDirection: "row", gap: 10, marginTop: 6 },
  permissionButton: { flex: 1, minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
  permissionButtonText: { color: "#fff", fontSize: 14, fontWeight: "700" }, playerBottomActionText: { color: "rgba(255,255,255,0.84)", fontSize: 11, fontWeight: "700" }, playerMusicPanel: { paddingTop: 4, paddingHorizontal: 12, paddingBottom: 48 }, playerPanelEyebrow: { color: "rgba(255,255,255,0.5)", fontSize: 11, fontWeight: "800", letterSpacing: 1.5 }, playerPanelHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }, playerPanelTitle: { color: "#fff", fontSize: 20, fontWeight: "800", marginTop: 4, marginBottom: 10 }, playerPanelClose: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.1)" }, playerMusicRow: { minHeight: 62, paddingHorizontal: 0, paddingVertical: 8, borderRadius: 14, flexDirection: "row", alignItems: "center", gap: 12 }, playerMusicRowPressed: { backgroundColor: "rgba(255,255,255,0.1)" }, playerMusicThumb: { width: 46, height: 46, borderRadius: 9, backgroundColor: "#1a1a1a" }, playerMusicThumbFallback: { width: 46, height: 46, borderRadius: 9, backgroundColor: "#262626", alignItems: "center", justifyContent: "center" }, playerMusicInfo: { flex: 1, minWidth: 0 }, playerMusicTitle: { color: "#fff", fontSize: 14, fontWeight: "700" }, playerMusicArtist: { color: "rgba(255,255,255,0.5)", fontSize: 12, marginTop: 3 }, desktopTrackInfo: { position: "absolute", alignItems: "flex-start", zIndex: 4 }, desktopTrackTitle: { color: "#fff", fontSize: 17, lineHeight: 21, fontWeight: "800" }, desktopTrackArtist: { color: "rgba(255,255,255,0.64)", fontSize: 13, marginTop: 4 }, desktopTrackActions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }, desktopProgressArea: { position: "absolute" }, desktopTransportRow: { justifyContent: "center", gap: 40 }, desktopBottomActions: { height: 42, gap: 8 }, desktopBottomAction: { width: 34, height: 34, minHeight: 34, borderRadius: 8 }, desktopAudioRouteStatus: { width: 22, height: 34 }, playerInfoCard: { marginTop: 14, padding: 16, borderRadius: 16, backgroundColor: "rgba(0,0,0,0.2)" }, playerQueue: { marginTop: 20, paddingBottom: 24 }, playerQueueRail: { gap: 10, paddingHorizontal: 2 }, playerQueueCard: { width: 112, minHeight: 150, padding: 8, borderRadius: 14, borderWidth: 1, borderColor: "transparent", backgroundColor: "rgba(0,0,0,0.16)" }, playerQueueThumb: { width: 94, height: 94, borderRadius: 10, overflow: "hidden", backgroundColor: "#171717", alignItems: "center", justifyContent: "center", marginBottom: 7 }, playerQueueImage: { width: "100%", height: "100%" }, playerQueueTrackTitle: { color: "#fff", fontSize: 12, fontWeight: "700" }, playerQueueArtist: { color: "#777", fontSize: 10, marginTop: 2 }, primaryControls: { marginTop: 34, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 42 }, secondaryControls: { marginTop: 16, paddingHorizontal: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, playButton: { width: 60, height: 60, borderRadius: 30, borderWidth: 0, borderColor: "transparent", alignItems: "center", justifyContent: "center" }, oldTransportButton: { width: 68, height: 68, alignItems: "center", justifyContent: "center" }, playButtonLandscape: { width: 58, height: 58 }, skipButton: { width: 60, height: 60, borderRadius: 30, borderWidth: 0, borderColor: "transparent", alignItems: "center", justifyContent: "center" }, skipButtonLandscape: { width: 32, height: 32 }, modeButton: { width: 44, height: 44, borderRadius: 0, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" }, modeButtonLandscape: { width: 40, height: 40, borderRadius: 0 },   modeButtonActive: { borderRadius: 22, backgroundColor: "transparent" }, repeatButton: { width: 44, height: 44, borderRadius: 0 }, repeatButtonLandscape: { width: 40, height: 40, borderRadius: 0 }, repeatIcon: { width: 30, height: 30, alignItems: "center", justifyContent: "center" }, repeatOneBadge: { position: "absolute", right: 2, bottom: 1, fontSize: 10, lineHeight: 11, fontWeight: "800" },   queue: { marginTop: 18 }, actionSheetOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "transparent" },
  // Paisagem: as barras viram um painel encostado à direita e deixam a coluna
  // do player (capa e controles) completamente livre.
  actionSheetOverlayLandscape: { justifyContent: "flex-start", alignItems: "flex-end" },
  trackActionSheetLandscape: { alignSelf: "flex-end", height: "100%", borderRadius: 0, borderLeftWidth: 1, borderLeftColor: "#1b1b1b" },   actionSheetActions: { flexDirection: "row", gap: 10 }, actionSheetInfoButton: { minHeight: 52, marginTop: 10, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 }, metadataPanel: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1, gap: 2 }, metadataRow: { minHeight: 32, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }, metadataLabel: { flexShrink: 0, color: "rgba(255,255,255,0.48)", fontSize: 12 }, metadataValue: { flex: 1, color: "rgba(255,255,255,0.86)", fontSize: 12, textAlign: "right" }, actionSheetAction: { flex: 1, minHeight: 52, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#151515" }, speedOptions: { marginTop: 10, padding: 0, borderRadius: 22, borderWidth: 0, overflow: "hidden" }, speedSliderContainer: { gap: 0, paddingHorizontal: 0 }, speedSliderLabels: { display: "none" }, speedSliderLabel: { fontSize: 12, fontWeight: "700" }, speedSliderValue: { fontSize: 16, fontWeight: "800" }, speedSliderTrack: { height: 58, marginHorizontal: 2, borderRadius: 22, position: "relative", justifyContent: "center", overflow: "hidden" }, speedSliderFill: { position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 22, zIndex: 1 }, trackActionSheet: { width: "100%", alignSelf: "stretch", paddingTop: 10, paddingHorizontal: 20, borderRadius: 0, backgroundColor: "#000", borderWidth: 0, overflow: "hidden" }, actionSheetScroll: { flexShrink: 1 }, actionSheetScrollContent: { paddingBottom: 8 }, actionSheetHandle: { alignSelf: "center", width: 42, height: 4, borderRadius: 2, marginBottom: 20, backgroundColor: "#666" }, actionSheetTrack: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 20 }, actionSheetCover: { width: 48, height: 48, borderRadius: 12, borderWidth: 1, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "#252525" }, actionSheetCoverImage: { width: "100%", height: "100%" }, actionSheetTrackInfo: { flex: 1, minWidth: 0 }, actionSheetTitle: { color: "#fff", fontSize: 16, fontWeight: "700" }, actionSheetArtist: { color: "#888", fontSize: 13, marginTop: 5 }, actionSheetShare: { width: 44, height: 44, borderRadius: 22, borderWidth: 0, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" }, actionSheetDelete: { minHeight: 52, paddingHorizontal: 16, borderRadius: 16, borderWidth: 1, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#151515" }, actionSheetDeleteText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  queueRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomColor: "#111", borderBottomWidth: 1 }, queueThumb: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#151515", alignItems: "center", justifyContent: "center", overflow: "hidden" }, queueThumbImage: { width: "100%", height: "100%" }, actionSheetTouchTarget: { width: "100%", alignItems: "stretch" }, actionSheetHandleTouchTarget: { minHeight: 34, alignItems: "center", justifyContent: "center" }, libraryScroll: { paddingTop: 18, paddingBottom: 150 }, libraryEyebrow: { color: "rgba(255,255,255,0.52)", fontSize: 11, fontWeight: "800", letterSpacing: 1.6, paddingHorizontal: 22 }, libraryTitle: { color: "#fff", fontSize: 30, fontWeight: "800", letterSpacing: -0.8, paddingHorizontal: 22, marginTop: 7 }, librarySubtitle: { color: "rgba(255,255,255,0.56)", fontSize: 14, paddingHorizontal: 22, marginTop: 6 }, folderRail: { gap: 14, paddingHorizontal: 22, paddingTop: 20, paddingBottom: 28 }, playlistGroups: { width: "100%" }, playlistGroup: { width: "100%" }, playlistGrid: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start" }, folderCard: { width: 154, padding: 10, borderRadius: 20, borderWidth: 1, backgroundColor: "rgba(255,255,255,0.07)" }, folderCover: { width: 134, height: 134, borderRadius: 14, alignItems: "center", justifyContent: "center", overflow: "hidden" }, folderCoverImage: { width: "100%", height: "100%" }, folderBadge: { position: "absolute", right: 7, bottom: 7, width: 27, height: 27, borderRadius: 14, backgroundColor: "rgba(0,0,0,0.52)", alignItems: "center", justifyContent: "center" }, folderTitle: { color: "#fff", fontSize: 15, fontWeight: "800", marginTop: 10, flexShrink: 1 }, folderSubtitle: { color: "rgba(255,255,255,0.54)", fontSize: 12, marginTop: 4, flexShrink: 1 }, librarySectionTitle: { color: "#fff", fontSize: 19, fontWeight: "800", paddingHorizontal: 22, marginTop: 2 }, libraryGroupTitle: { color: "#fff", fontSize: 18, fontWeight: "800", paddingHorizontal: 22, marginTop: 18 }, folderScreen: { flex: 1, backgroundColor: "#000" }, folderHeader: { minHeight: 68, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.1)" }, folderHeaderTitle: { flex: 1 }, folderScreenTitle: { color: "#fff", fontSize: 20, fontWeight: "800" }, folderScreenSubtitle: { color: "rgba(255,255,255,0.54)", fontSize: 12, marginTop: 3 }, folderTrackList: { paddingBottom: 120 }, coverSquare: { borderRadius: 24, width: 300, height: 300, marginTop: 54 },
  playerUtilityActions: { position: "absolute", height: 44, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", zIndex: 5 },
  playerUtilityActionsLandscape: { justifyContent: "flex-end" },
  playerUtilityButton: { width: 40, height: 42, alignItems: "center", justifyContent: "center" },
  playerTrailingActions: { flexDirection: "row", alignItems: "center", gap: 6 }, playerQueueAction: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: "rgba(255,255,255,0.18)", backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  playerControlRow: { position: "absolute", height: 72, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 44, zIndex: 5 },
  playerTransportButton: { width: 48, height: 56, alignItems: "center", justifyContent: "center" },
  playerCenterPlayButton: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" },
  volumeControlArea: { position: "absolute", height: 40, paddingHorizontal: 26, flexDirection: "row", alignItems: "center", zIndex: 6 },
  volumeSliderRow: { width: "100%", height: 40, flexDirection: "row", alignItems: "center", gap: 10 },
  volumeTrackHitTarget: { flex: 1, height: 40, justifyContent: "center" },
  volumeTrack: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.22)", overflow: "visible", justifyContent: "center" },
  volumeFill: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.92)" }, volumeThumb: { position: "absolute", width: 12, height: 12, marginLeft: -6, borderRadius: 6, backgroundColor: "#fff" },
  lyricsOverlayProgress: { paddingHorizontal: 4 },
  lyricsOverlayTransportRow: { height: 72, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 24 },
});
