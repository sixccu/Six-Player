import { MaterialIcons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as MediaLibrary from "expo-media-library";
import * as Battery from "expo-battery";
import * as ScreenOrientation from "expo-screen-orientation";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { Asset } from "expo-asset";
import { requestRecordingPermissionsAsync, setAudioModeAsync, setIsAudioActiveAsync, useAudioPlayer, useAudioPlayerStatus, type AudioSample } from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useVideoPlayer, VideoView, type VideoPlayer } from "expo-video";
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  PanResponder,
  Image,
  Modal,
  Platform,
  Pressable,
  Linking,
  StyleSheet,
  Text,
  TextInput,
  View,
  NativeModules,
  DeviceEventEmitter,
  useWindowDimensions,
} from "react-native";
import { ScreenContainer } from "@/components/screen-container";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as jpeg from "jpeg-js";
import Svg, { Path } from "react-native-svg";

const USER_LOGO = require("../../assets/images/icon.png");
const APP_LOGO_ASSET = Asset.fromModule(USER_LOGO);
const APP_LOGO_URI = APP_LOGO_ASSET.localUri ?? APP_LOGO_ASSET.uri;
const INSTAGRAM_URL = "https://www.instagram.com/onexxe?igsh=MXhiZXVidmFybWh3Zw==";

type Track = {
  id: string;
  title: string;
  artist: string;
  uri?: string;
  duration?: number;
  coverUri?: string;
  dominantColor?: string;
  assetId?: string;
};

type PlaybackMode = "off" | "auto" | "repeat";

type LocalVideo = {
  id: string;
  filename: string;
  uri: string;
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

const TEST_AUDIO_ASSET = require("../../assets/audio/stereolove2-test-30s.mp3");
const TEST_COVER_ASSET = require("../../assets/images/ilove-hatemyself-cover.jpg");
const TEST_COVER_URI = Asset.fromModule(TEST_COVER_ASSET).uri;
const TEST_TRACK_ID = "bundled-ilove-hate-myself";
const TEST_TRACK_DURATION = 162.108;

function formatTime(value = 0) {
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function ArtistLabel({ artist, style }: { artist: string; style: object }) {
  return (
    <View style={styles.artistLabel}>
      <Text numberOfLines={1} style={style}>{artist}</Text>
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

function SwipeToDeleteRow({ children, onPress, onDelete }: { children: ReactNode; onPress: () => void; onDelete: () => void }) {
  const armed = useRef(false);
  const didDelete = useRef(false);
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => armed.current && Math.abs(gesture.dx) > 8,
    onPanResponderMove: () => {
      // O arraste é intencionalmente invisível; a linha não se desloca nem revela conteúdo.
    },
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dx > 90) {
        didDelete.current = true;
        onDelete();
      }
      armed.current = false;
    },
    onPanResponderTerminate: () => {
      armed.current = false;
    },
  }), [onDelete]);

  return (
    <View style={styles.swipeRowContainer}>
      <Animated.View {...responder.panHandlers}>
        <Pressable
          onPress={() => { if (!didDelete.current) onPress(); didDelete.current = false; }}
          onLongPress={() => { armed.current = true; }}
          delayLongPress={260}
          style={({ pressed }) => [styles.trackRow, pressed && { opacity: 0.65 }]}
          accessibilityLabel="Segure e arraste para a direita para remover"
        >
          {children}
        </Pressable>
      </Animated.View>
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
};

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
        if (nativeMetadata?.artist || nativeMetadata?.title || nativeMetadata?.coverUri || nativeMetadata?.dominantColor) return nativeMetadata;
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
      if (frameEnd > frameStart && (frameId === "TPE1" || frameId === "TP1" || frameId === "TIT2" || frameId === "TT2")) {
        const value = decodeId3Text(bytes.slice(frameStart, frameEnd));
        if (frameId === "TPE1" || frameId === "TP1") artist = value;
        if (frameId === "TIT2" || frameId === "TT2") title = value;
      }
      offset = frameEnd;
      if (artist && title) break;
    }
    if (artist || title) return { ...nativeMetadata, artist: artist || nativeMetadata?.artist, title: title || nativeMetadata?.title };
    const legacyStart = findBytes(bytes, [0x54, 0x41, 0x47], Math.max(0, bytes.length - 256));
    if (legacyStart >= 0 && legacyStart + 128 <= bytes.length) {
      const readLegacyField = (start: number, length: number) => Array.from(bytes.slice(start, start + length)).map((value) => String.fromCharCode(value)).join("").replace(/\0/g, "").trim();
      return { ...nativeMetadata, title: readLegacyField(legacyStart + 3, 30) || nativeMetadata?.title, artist: readLegacyField(legacyStart + 33, 30) || nativeMetadata?.artist };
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

function ambientColorFor(source?: { uri: string } | number, sampledColor?: string) {
  if (!source || !sampledColor) return "#FFFFFF";
  return sampledColor;
}

async function extractCoverColor(uri?: string) {
  if (!uri) return undefined;
  try {
    let base64: string;
    if (uri.startsWith("data:")) {
      base64 = uri.slice(uri.indexOf(",") + 1);
    } else if (Platform.OS === "web") {
      const response = await fetch(uri);
      base64 = bytesToBase64(new Uint8Array(await response.arrayBuffer()));
    } else {
      base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    }
    const bytes = base64ToBytes(base64);
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return undefined;
    const decoded = jpeg.decode(bytes, { useTArray: true });
    const { data, width, height } = decoded;
    const step = Math.max(1, Math.floor(Math.max(width, height) / 64));
    let red = 0;
    let green = 0;
    let blue = 0;
    let count = 0;
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const index = (y * width + x) * 4;
        const alpha = data[index + 3];
        if (alpha < 24) continue;
        const pixelRed = data[index];
        const pixelGreen = data[index + 1];
        const pixelBlue = data[index + 2];
        const luminance = (pixelRed * 0.2126) + (pixelGreen * 0.7152) + (pixelBlue * 0.0722);
        if (luminance < 10) continue;
        red += pixelRed;
        green += pixelGreen;
        blue += pixelBlue;
        count += 1;
      }
    }
    if (!count) return undefined;
    const boost = (value: number) => Math.min(255, Math.round((value / count) * 1.18));
    return `#${[boost(red), boost(green), boost(blue)].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
  } catch {
    return undefined;
  }
}

function withAlpha(hex: string, alpha: number) {
  const normalized = hex.replace("#", "");
  const red = Number.parseInt(normalized.slice(0, 2), 16);
  const green = Number.parseInt(normalized.slice(2, 4), 16);
  const blue = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function lightenHex(hex: string, amount: number) {
  const normalized = hex.replace("#", "");
  const channels = [0, 2, 4].map((offset) => Number.parseInt(normalized.slice(offset, offset + 2), 16));
  return `#${channels.map((channel) => Math.min(255, Math.round(channel + (255 - channel) * amount)).toString(16).padStart(2, "0")).join("")}`;
}

const VISUALIZER_FFT_SIZE = 512;
const FFT_WINDOW = Float64Array.from({ length: VISUALIZER_FFT_SIZE }, (_, index) => 0.5 * (1 - Math.cos((2 * Math.PI * index) / (VISUALIZER_FFT_SIZE - 1))));

type SpectrumWorkspace = {
  real: Float64Array;
  imaginary: Float64Array;
};

function createSpectrumWorkspace(): SpectrumWorkspace {
  return { real: new Float64Array(VISUALIZER_FFT_SIZE), imaginary: new Float64Array(VISUALIZER_FFT_SIZE) };
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

function analyzeAudioSpectrum(sample: AudioSample, workspace: SpectrumWorkspace) {
  const firstChannel = sample.channels[0]?.frames ?? [];
  const frameCount = Math.min(VISUALIZER_FFT_SIZE, firstChannel.length);
  if (frameCount < 64 || sample.channels.length === 0) return { bassRms: 0, beatRms: 0, energyRms: 0 };

  const fftSize = 2 ** Math.floor(Math.log2(frameCount));
  const real = workspace.real;
  const imaginary = workspace.imaginary;
  real.fill(0, 0, fftSize);
  imaginary.fill(0, 0, fftSize);
  const channelCount = sample.channels.length;
  let framePower = 0;
  for (let index = 0; index < fftSize; index += 1) {
    let mixedSample = 0;
    for (const channel of sample.channels) mixedSample += channel.frames[index] ?? 0;
    const window = fftSize === VISUALIZER_FFT_SIZE ? FFT_WINDOW[index] : 0.5 * (1 - Math.cos((2 * Math.PI * index) / Math.max(1, fftSize - 1)));
    real[index] = (mixedSample / channelCount) * window;
    framePower += real[index] * real[index];
  }

  for (let index = 1, reversed = 0; index < fftSize; index += 1) {
    let bit = fftSize >> 1;
    while (reversed & bit) {
      reversed ^= bit;
      bit >>= 1;
    }
    reversed ^= bit;
    if (index < reversed) {
      const realValue = real[index];
      real[index] = real[reversed];
      real[reversed] = realValue;
      const imaginaryValue = imaginary[index];
      imaginary[index] = imaginary[reversed];
      imaginary[reversed] = imaginaryValue;
    }
  }

  for (let blockSize = 2; blockSize <= fftSize; blockSize *= 2) {
    const halfBlock = blockSize / 2;
    const phaseStep = (-2 * Math.PI) / blockSize;
    for (let blockStart = 0; blockStart < fftSize; blockStart += blockSize) {
      for (let offset = 0; offset < halfBlock; offset += 1) {
        const phase = phaseStep * offset;
        const cosine = Math.cos(phase);
        const sine = Math.sin(phase);
        const evenIndex = blockStart + offset;
        const oddIndex = evenIndex + halfBlock;
        const transformedReal = (real[oddIndex] * cosine) - (imaginary[oddIndex] * sine);
        const transformedImaginary = (real[oddIndex] * sine) + (imaginary[oddIndex] * cosine);
        real[oddIndex] = real[evenIndex] - transformedReal;
        imaginary[oddIndex] = imaginary[evenIndex] - transformedImaginary;
        real[evenIndex] += transformedReal;
        imaginary[evenIndex] += transformedImaginary;
      }
    }
  }

  const halfSpectrum = Math.floor(fftSize / 2);
  const bassEndBin = Math.min(8, halfSpectrum - 1);
  const beatEndBin = Math.min(24, halfSpectrum - 1);
  const energyRms = clamp01(Math.sqrt(framePower / Math.max(1, fftSize)) * 2.4);
  let bassPower = 0;
  let beatPower = 0;
  for (let bin = 1; bin <= halfSpectrum - 1; bin += 1) {
    const magnitude = Math.hypot(real[bin], imaginary[bin]) / (fftSize / 2);
    const power = magnitude * magnitude;
    if (bin <= beatEndBin) {
      beatPower += power;
      if (bin <= bassEndBin) bassPower += power;
    }
  }
  // Use o RMS absoluto das bandas, não a proporção entre grave e energia total.
  // A proporção fazia uma faixa leve parecer mais forte quando havia pouca energia
  // nas demais frequências. O valor absoluto mantém grave forte > grave fraco.
  const bassBandRms = Math.sqrt(bassPower / Math.max(1, bassEndBin));
  const beatBandRms = Math.sqrt(beatPower / Math.max(1, beatEndBin));
  return {
    bassRms: clamp01(bassBandRms * 2.4),
    beatRms: clamp01(beatBandRms * 1.7),
    energyRms,
  };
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

const AUDIO_REACTIVE_VISUALIZER_ENABLED = true;
const VISUALIZER_MAX_TRANSLATION = 34;
const VISUALIZER_MAX_SCALE = 0.22;
const VISUALIZER_MAX_STRETCH = 0.16;
const VISUALIZER_MAX_ROTATION = 2.4;

function AmbientLights({ cover, color, visualizerLevel, visualizerPhase }: { cover?: { uri: string } | number; color?: string; visualizerLevel: Animated.Value; visualizerPhase: Animated.Value }) {
  const { width: windowWidth } = useWindowDimensions();
  const loopProgress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    loopProgress.setValue(0);
    const loopAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(loopProgress, { toValue: 1, duration: 26000, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(loopProgress, { toValue: 0, duration: 26000, easing: Easing.linear, useNativeDriver: true }),
      ]),
    );
    loopAnimation.start();
    return () => loopAnimation.stop();
  }, [loopProgress]);

  // Duas bolas permanecem no visualizador: a superior vai para a direita e a
  // inferior para a esquerda. O deslocamento termina com metade da bola fora
  // da tela, fazendo a troca pelas bordas parecer um portal contínuo.
  const topHorizontal = loopProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [-130, windowWidth - 130],
  });
  const bottomHorizontal = loopProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [windowWidth - 130, -130],
  });
  const motionX = visualizerPhase.interpolate({ inputRange: [-1, 0, 1], outputRange: [-1, 0, 1] });
  const motionY = visualizerPhase.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.65, 0, -0.65] });
  const topRotation = visualizerPhase.interpolate({ inputRange: [-1, 0, 1], outputRange: [`-${VISUALIZER_MAX_ROTATION}deg`, "0deg", `${VISUALIZER_MAX_ROTATION}deg`] });
  const bottomRotation = visualizerPhase.interpolate({ inputRange: [-1, 0, 1], outputRange: [`${VISUALIZER_MAX_ROTATION}deg`, "0deg", `-${VISUALIZER_MAX_ROTATION}deg`] });
  const audioScaleX = visualizerLevel.interpolate({ inputRange: [0, 1], outputRange: [1, 1 + VISUALIZER_MAX_STRETCH] });
  const audioScaleY = visualizerLevel.interpolate({ inputRange: [0, 1], outputRange: [1, 1 + VISUALIZER_MAX_SCALE] });
  const audioScaleXReversed = visualizerLevel.interpolate({ inputRange: [0, 1], outputRange: [1, 1 + VISUALIZER_MAX_SCALE] });
  const audioScaleYReversed = visualizerLevel.interpolate({ inputRange: [0, 1], outputRange: [1, 1 + VISUALIZER_MAX_STRETCH] });
  const ambientColor = ambientColorFor(cover, color);
  const trailDistance = 72;
  const trailFarDistance = 138;
  const trailNearOpacity = visualizerLevel.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.88] });
  const trailFarOpacity = visualizerLevel.interpolate({ inputRange: [0, 1], outputRange: [0.14, 0.52] });
  const topTransform = [
    { translateX: Animated.add(topHorizontal, Animated.multiply(motionX, VISUALIZER_MAX_TRANSLATION)) },
    { translateY: Animated.multiply(motionY, VISUALIZER_MAX_TRANSLATION) },
    { rotate: topRotation },
    { scaleX: audioScaleX },
    { scaleY: audioScaleY },
  ];
  const topTrailNearTransform = [
    { translateX: Animated.add(Animated.add(topHorizontal, -trailDistance), Animated.multiply(motionX, VISUALIZER_MAX_TRANSLATION * 0.72)) },
    { translateY: Animated.multiply(motionY, VISUALIZER_MAX_TRANSLATION * 0.72) },
    { rotate: topRotation },
    { scaleX: audioScaleX },
    { scaleY: audioScaleY },
  ];
  const topTrailFarTransform = [
    { translateX: Animated.add(Animated.add(topHorizontal, -trailFarDistance), Animated.multiply(motionX, VISUALIZER_MAX_TRANSLATION * 0.48)) },
    { translateY: Animated.multiply(motionY, VISUALIZER_MAX_TRANSLATION * 0.48) },
    { rotate: topRotation },
    { scaleX: audioScaleX },
    { scaleY: audioScaleY },
  ];
  const bottomTransform = [
    { translateX: Animated.add(bottomHorizontal, Animated.multiply(motionX, -VISUALIZER_MAX_TRANSLATION)) },
    { translateY: Animated.multiply(motionY, -VISUALIZER_MAX_TRANSLATION) },
    { rotate: bottomRotation },
    { scaleX: audioScaleXReversed },
    { scaleY: audioScaleYReversed },
  ];
  const bottomTrailNearTransform = [
    { translateX: Animated.add(Animated.add(bottomHorizontal, trailDistance), Animated.multiply(motionX, -VISUALIZER_MAX_TRANSLATION * 0.72)) },
    { translateY: Animated.multiply(motionY, -VISUALIZER_MAX_TRANSLATION * 0.72) },
    { rotate: bottomRotation },
    { scaleX: audioScaleXReversed },
    { scaleY: audioScaleYReversed },
  ];
  const bottomTrailFarTransform = [
    { translateX: Animated.add(Animated.add(bottomHorizontal, trailFarDistance), Animated.multiply(motionX, -VISUALIZER_MAX_TRANSLATION * 0.48)) },
    { translateY: Animated.multiply(motionY, -VISUALIZER_MAX_TRANSLATION * 0.48) },
    { rotate: bottomRotation },
    { scaleX: audioScaleXReversed },
    { scaleY: audioScaleYReversed },
  ];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      <Animated.View style={[styles.ambientOne, { top: -24, backgroundColor: withAlpha(ambientColor, 0.1), opacity: trailFarOpacity }, { transform: topTrailFarTransform }]} />
      <Animated.View style={[styles.ambientOne, { top: -24, backgroundColor: withAlpha(ambientColor, 0.14), opacity: trailNearOpacity }, { transform: topTrailNearTransform }]} />
      <Animated.View style={[styles.ambientTwo, { backgroundColor: withAlpha(ambientColor, 0.1), opacity: trailFarOpacity }, { transform: bottomTrailFarTransform }]} />
      <Animated.View style={[styles.ambientTwo, { backgroundColor: withAlpha(ambientColor, 0.14), opacity: trailNearOpacity }, { transform: bottomTrailNearTransform }]} />
      <Animated.View style={[styles.ambientOne, { top: -24, backgroundColor: withAlpha(ambientColor, 0.2) }, { transform: topTransform }]} />
      <Animated.View style={[styles.ambientTwo, { backgroundColor: withAlpha(ambientColor, 0.2) }, { transform: bottomTransform }]} />
    </View>
  );
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<"library" | "favorites">("library");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTrack, setActiveTrack] = useState<Track | null>(null);
  const [ambientColor, setAmbientColor] = useState<string | undefined>(undefined);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isLandscape, setIsLandscape] = useState(false);
  // O fundo do Modal ocupa toda a tela; somente a capa recebe um recuo manual
  // para continuar visualmente afastada da câmera/notch.
  const playerTopInset = isLandscape ? 10 : 56;
  const landscapeCoverSize = Math.max(136, Math.min(210, Math.floor((windowHeight - 170) * 0.7)));
  const [backgroundPlayback, setBackgroundPlayback] = useState(false);
  const [audioSamplingPermissionGranted, setAudioSamplingPermissionGranted] = useState(Platform.OS === "web");
  const [localVideos, setLocalVideos] = useState<LocalVideo[]>([]);
  const [playMode, setPlayMode] = useState<PlaybackMode>("off");
  const [shuffleEnabled, setShuffleEnabled] = useState(false);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [seekPreviewTime, setSeekPreviewTime] = useState<number | null>(null);
  const [hiddenTrackIds, setHiddenTrackIds] = useState<string[]>([]);
  const [deviceBannerVisible, setDeviceBannerVisible] = useState(false);
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const audioPlayer = useAudioPlayer();
  const status = useAudioPlayerStatus(audioPlayer);

  const spectrumWorkspace = useMemo(createSpectrumWorkspace, []);
  const activeTrackId = activeTrack?.id;
  const hasActiveTrack = Boolean(activeTrackId);
  const localVideo = activeTrack ? findMatchingVideo(activeTrack, localVideos) : undefined;
  const localVideoPlayer = useVideoPlayer(localVideo?.uri ?? null, (player) => {
    player.muted = true;
    player.staysActiveInBackground = false;
    player.timeUpdateEventInterval = 0.1;
  });
  const coverRotation = useRef(new Animated.Value(0)).current;
  const visualizerLevel = useRef(new Animated.Value(0)).current;
  const visualizerPhase = useRef(new Animated.Value(0)).current;
  const bassEnvelope = useRef(0);
  const previousBassEnergy = useRef(0);
  const previousBeatEnergy = useRef(0);
  const previousFrameEnergy = useRef(0);
  // Os valores iniciais precisam ficar abaixo de uma waveform PCM normalizada;
  // pisos altos faziam faixas com mixagem silenciosa nunca ultrapassarem o threshold.
  const bassNoiseFloor = useRef(0.008);
  const bassPeak = useRef(0.12);
  const beatNoiseFloor = useRef(0.012);
  const beatPeak = useRef(0.16);
  const energyNoiseFloor = useRef(0.02);
  const energyPeak = useRef(0.3);
  const visualizerSampleCount = useRef(0);
  const lastVisualizerLogAt = useRef(0);
  const webAudioContext = useRef<AudioContext | null>(null);
  const webAnalyser = useRef<AnalyserNode | null>(null);
  const webSourceNode = useRef<MediaElementAudioSourceNode | null>(null);
  const webAnimationFrame = useRef<number | null>(null);
  const lastBeatTimestamp = useRef(-Infinity);
  const phaseSign = useRef(1);
  const visualizerMotionPhase = useRef(0);
  const endHandled = useRef(false);
  const coverScanId = useRef(0);
  const statusRef = useRef(status);
  const backgroundPlaybackRef = useRef(backgroundPlayback);
  const preloadCoversRef = useRef<(items: Track[]) => void>(() => undefined);
  const playTrackRef = useRef<(track: Track) => void>(() => undefined);
  const localVideoPlayerRef = useRef<VideoPlayer | null>(null);
  const videoManualPlayback = useRef(false);
  localVideoPlayerRef.current = localVideoPlayer;
  backgroundPlaybackRef.current = backgroundPlayback;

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


  useEffect(() => {
    let cancelled = false;
    setAmbientColor(activeTrack?.dominantColor);
    if (!activeTrack?.coverUri || activeTrack.dominantColor) return () => { cancelled = true; };
    void extractCoverColor(activeTrack.coverUri).then((color) => {
      if (!cancelled) setAmbientColor(color);
    });
    return () => { cancelled = true; };
  }, [activeTrack?.id, activeTrack?.coverUri, activeTrack?.dominantColor]);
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
    if (!AUDIO_REACTIVE_VISUALIZER_ENABLED || Platform.OS === "web" || !audioSamplingPermissionGranted || !activeTrack || !status?.isLoaded || !status?.playing) {
      if (__DEV__ && Platform.OS !== "web") console.debug("[one visualizer] sampling aguardando player", { permission: audioSamplingPermissionGranted, supported: audioPlayer.isAudioSamplingSupported, hasTrack: Boolean(activeTrack), loaded: status?.isLoaded, playing: status?.playing });
      return;
    }
    try {
      const subscription = audioPlayer.addListener("audioSampleUpdate", (sample: AudioSample) => {
        if (sample.channels.length === 0) return;
        const { bassRms, beatRms, energyRms } = analyzeAudioSpectrum(sample, spectrumWorkspace);
        visualizerSampleCount.current += 1;

        // A amplitude varia bastante entre codecs, faixas e volume. O piso acompanha o ruído
        // lentamente, enquanto o pico decai devagar; assim a faixa se calibra sem usar timer.
        bassNoiseFloor.current += (Math.min(bassRms, bassNoiseFloor.current * 1.5) - bassNoiseFloor.current) * 0.025;
        bassPeak.current = Math.max(bassRms, bassPeak.current * 0.995);
        beatNoiseFloor.current += (Math.min(beatRms, beatNoiseFloor.current * 1.5) - beatNoiseFloor.current) * 0.025;
        beatPeak.current = Math.max(beatRms, beatPeak.current * 0.995);
        energyNoiseFloor.current += (Math.min(energyRms, energyNoiseFloor.current * 1.5) - energyNoiseFloor.current) * 0.025;
        energyPeak.current = Math.max(energyRms, energyPeak.current * 0.995);
        const bassRange = Math.max(0.003, bassPeak.current - bassNoiseFloor.current);
        const beatRange = Math.max(0.004, beatPeak.current - beatNoiseFloor.current);
        const energyRange = Math.max(0.01, energyPeak.current - energyNoiseFloor.current);
        // O valor já é a energia relativa da banda; subtrair somente o piso
        // preserva graves reais que ficariam abaixo de um multiplicador rígido.
        const bassStrength = clamp01((bassRms - bassNoiseFloor.current) / bassRange);
        const beatStrength = clamp01((beatRms - beatNoiseFloor.current) / beatRange);
        const energyStrength = clamp01((energyRms - energyNoiseFloor.current) / energyRange);
        const bassLevel = clamp01(Math.pow(bassStrength, 1.18));
        const beatLevel = clamp01(Math.pow(beatStrength, 1.12));
        const bassRise = clamp01((bassRms - previousBassEnergy.current) / Math.max(0.003, bassRange * 0.24));
        const beatRise = clamp01((beatRms - previousBeatEnergy.current) / Math.max(0.004, beatRange * 0.24));
        const energyRise = clamp01((energyRms - previousFrameEnergy.current) / Math.max(0.008, energyRange * 0.24));
        const beatAccent = clamp01((bassRise * 0.68) + (beatRise * 0.14) + (energyRise * 0.18));
        // O ataque só pode dominar quando também houver energia grave suficiente.
        // Assim, um pico pequeno após silêncio não supera um grave realmente forte.
        const attackLevel = clamp01((beatAccent - 0.08) / 0.72);
        const attackPulse = clamp01(attackLevel * (0.35 + bassLevel * 0.65));
        const targetLevel = clamp01((bassLevel * 0.38) + (beatLevel * 0.12) + (energyStrength * 0.08) + (attackPulse * 0.42));
        const smoothing = targetLevel > bassEnvelope.current ? 0.82 : 0.14;
        bassEnvelope.current += (targetLevel - bassEnvelope.current) * smoothing;
        visualizerLevel.setValue(bassEnvelope.current);

        if (__DEV__ && Date.now() - lastVisualizerLogAt.current > 2000) {
          lastVisualizerLogAt.current = Date.now();
          console.debug("[one visualizer] audioSampleUpdate", {
            samples: visualizerSampleCount.current,
            frames: sample.channels[0]?.frames.length ?? 0,
            timestamp: sample.timestamp,
            bassRms: Number(bassRms.toFixed(5)),
            beatRms: Number(beatRms.toFixed(5)),
            energyRms: Number(energyRms.toFixed(5)),
            bassStrength: Number(bassStrength.toFixed(3)),
            beatStrength: Number(beatStrength.toFixed(3)),
            level: Number(bassEnvelope.current.toFixed(3)),
          });
        }

        // No Android, expo-audio envia `timestamp` em milissegundos (ref.currentPosition).
        // Não converter novamente: isso faria o bloqueio anti-repetição durar cerca de 90 segundos.
        const rawTimestamp = Number.isFinite(sample.timestamp) ? sample.timestamp : 0;
        // O módulo Android emite currentPosition em ms; outras plataformas/documentações usam s.
        const timestamp = rawTimestamp > 1000 ? rawTimestamp : rawTimestamp * 1000;
        const timestampForDebounce = timestamp || Date.now();
        const isBeatAttack = beatAccent > 0.08 && timestampForDebounce - lastBeatTimestamp.current > 90;
        if (isBeatAttack) {
          phaseSign.current *= -1;
          visualizerMotionPhase.current += phaseSign.current * (0.8 + beatAccent * 1.8);
          lastBeatTimestamp.current = timestampForDebounce;
        }
        // A fase acumula somente eventos reais de áudio. A energia do grave controla
        // a velocidade: em silêncio a bola fica estável; no kick ela percorre o ciclo
        // mais rapidamente, sem depender de timer ou valor aleatório.
        const motionLevel = clamp01((attackPulse * 0.72) + (bassLevel * 0.28));
        visualizerMotionPhase.current += 0.04 + motionLevel * 1.65;
        visualizerPhase.setValue(Math.sin(visualizerMotionPhase.current) * motionLevel);
        previousBassEnergy.current = bassRms;
        previousBeatEnergy.current = beatRms;
        previousFrameEnergy.current = energyRms;
      });
      // Recria o Visualizer depois do play para vinculá-lo ao audioSessionId atual.
      audioPlayer.setAudioSamplingEnabled(false);
      audioPlayer.setAudioSamplingEnabled(true);
      return () => {
        audioPlayer.setAudioSamplingEnabled(false);
        subscription.remove();
        visualizerLevel.stopAnimation();
        visualizerPhase.stopAnimation();
        visualizerLevel.setValue(0);
        visualizerPhase.setValue(0);
        bassEnvelope.current = 0;
        previousBassEnergy.current = 0;
        previousBeatEnergy.current = 0;
        bassNoiseFloor.current = 0.008;
        bassPeak.current = 0.12;
        beatNoiseFloor.current = 0.012;
        beatPeak.current = 0.16;
        energyNoiseFloor.current = 0.02;
        energyPeak.current = 0.3;
        visualizerSampleCount.current = 0;
        lastVisualizerLogAt.current = 0;
        lastBeatTimestamp.current = -Infinity;
        phaseSign.current = 1;
        visualizerMotionPhase.current = 0;
      };
    } catch {
      return undefined;
    }
  }, [activeTrack, activeTrackId, audioPlayer, audioSamplingPermissionGranted, hasActiveTrack, spectrumWorkspace, status?.isLoaded, status?.playing, visualizerLevel, visualizerPhase]);

  useEffect(() => {
    if (!AUDIO_REACTIVE_VISUALIZER_ENABLED || Platform.OS !== "web" || !status?.playing || !status?.isLoaded || !hasActiveTrack) return;

    const media = (audioPlayer as unknown as { media?: HTMLAudioElement }).media;
    const AudioContextConstructor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!media || !AudioContextConstructor) {
      if (__DEV__) console.debug("[one visualizer] Web Audio indisponível", { hasMedia: Boolean(media), hasAudioContext: Boolean(AudioContextConstructor) });
      return;
    }

    let cancelled = false;
    let context: AudioContext;
    let analyser: AnalyserNode;
    let source: MediaElementAudioSourceNode;
    try {
      context = new AudioContextConstructor();
      analyser = context.createAnalyser();
      analyser.fftSize = VISUALIZER_FFT_SIZE;
      analyser.smoothingTimeConstant = 0.68;
      source = context.createMediaElementSource(media);
      source.connect(analyser);
      analyser.connect(context.destination);
    } catch (error) {
      if (__DEV__) console.debug("[one visualizer] falha ao criar AnalyserNode Web", error);
      return;
    }
    webAudioContext.current = context;
    webAnalyser.current = analyser;
    webSourceNode.current = source;
    const frequencyData = new Uint8Array(analyser.frequencyBinCount);
    let previousBass = 0;
    let previousBeat = 0;
    let localBassPeak = 0.22;
    let localBeatPeak = 0.28;
    let localFloor = 0.012;
    let localBeatFloor = 0.018;
    let lastBeatAt = -Infinity;

    void context.resume();
    const update = () => {
      if (cancelled || media.paused) {
        webAnimationFrame.current = null;
        return;
      }
      analyser.getByteFrequencyData(frequencyData);
      const binHz = context.sampleRate / analyser.fftSize;
      const bassEnd = Math.max(2, Math.min(frequencyData.length - 1, Math.floor(250 / binHz)));
      const beatEnd = Math.max(bassEnd + 1, Math.min(frequencyData.length, Math.floor(2600 / binHz)));
      let bassPower = 0;
      let beatPower = 0;
      for (let bin = 1; bin < beatEnd; bin += 1) {
        const normalized = frequencyData[bin] / 255;
        const power = normalized * normalized;
        beatPower += power;
        if (bin <= bassEnd) bassPower += power;
      }
      const bassRms = Math.sqrt(bassPower / Math.max(1, bassEnd));
      const beatRms = Math.sqrt(beatPower / Math.max(1, beatEnd - 1));
      localFloor += (Math.min(bassRms, localFloor * 1.6) - localFloor) * 0.018;
      localBeatFloor += (Math.min(beatRms, localBeatFloor * 1.6) - localBeatFloor) * 0.018;
      localBassPeak = Math.max(bassRms, localBassPeak * 0.994);
      localBeatPeak = Math.max(beatRms, localBeatPeak * 0.994);
      const bassStrength = clamp01((bassRms - localFloor * 1.18) / Math.max(0.035, localBassPeak - localFloor));
      const beatStrength = clamp01((beatRms - localBeatFloor * 1.18) / Math.max(0.045, localBeatPeak - localBeatFloor));
      const bassLevel = clamp01(Math.pow(bassStrength, 1.18));
      const beatLevel = clamp01(Math.pow(beatStrength, 1.12));
      const bassRise = clamp01((bassRms - previousBass) / 0.035);
      const beatRise = clamp01((beatRms - previousBeat) / 0.045);
      const accent = clamp01(bassRise * 0.86 + beatRise * 0.14);
      const attackLevel = clamp01((accent - 0.10) / 0.58);
      const attackPulse = clamp01(attackLevel * (0.35 + bassLevel * 0.65));
      const target = clamp01(bassLevel * 0.38 + beatLevel * 0.12 + attackPulse * 0.42);
      bassEnvelope.current += (target - bassEnvelope.current) * (target > bassEnvelope.current ? 0.82 : 0.14);
      visualizerLevel.setValue(bassEnvelope.current);
      const now = performance.now();
      if (accent > 0.14 && now - lastBeatAt > 90) {
        phaseSign.current *= -1;
        lastBeatAt = now;
      }
      visualizerPhase.setValue(phaseSign.current * clamp01(attackPulse * 0.72 + bassLevel * 0.28));
      previousBass = bassRms;
      previousBeat = beatRms;
      if (__DEV__ && now - lastVisualizerLogAt.current > 2000) {
        lastVisualizerLogAt.current = now;
        console.debug("[one visualizer] web audio analyser", { bassRms: Number(bassRms.toFixed(4)), beatRms: Number(beatRms.toFixed(4)), bassStrength: Number(bassStrength.toFixed(3)), beatStrength: Number(beatStrength.toFixed(3)), level: Number(bassEnvelope.current.toFixed(3)) });
      }
      webAnimationFrame.current = requestAnimationFrame(update);
    };
    const startAnalysis = () => {
      void context.resume();
      if (webAnimationFrame.current === null) webAnimationFrame.current = requestAnimationFrame(update);
    };
    const stopAnalysis = () => {
      if (webAnimationFrame.current !== null) cancelAnimationFrame(webAnimationFrame.current);
      webAnimationFrame.current = null;
      bassEnvelope.current = 0;
      visualizerLevel.setValue(0);
      visualizerPhase.setValue(0);
    };
    media.addEventListener("play", startAnalysis);
    media.addEventListener("pause", stopAnalysis);
    if (!media.paused) startAnalysis();

    return () => {
      cancelled = true;
      media.removeEventListener("play", startAnalysis);
      media.removeEventListener("pause", stopAnalysis);
      if (webAnimationFrame.current !== null) cancelAnimationFrame(webAnimationFrame.current);
      webAnimationFrame.current = null;
      source.disconnect();
      analyser.disconnect();
      webSourceNode.current = null;
      webAnalyser.current = null;
      webAudioContext.current = null;
      void context.close();
    };
  }, [activeTrack, activeTrackId, audioPlayer, hasActiveTrack, spectrumWorkspace, status?.isLoaded, status?.playing, visualizerLevel, visualizerPhase]);

  useEffect(() => {
    if (status?.playing) return;
    visualizerLevel.stopAnimation();
    visualizerPhase.stopAnimation();
    visualizerLevel.setValue(0);
    visualizerPhase.setValue(0);
    bassEnvelope.current = 0;
    previousBassEnergy.current = 0;
    previousBeatEnergy.current = 0;
    previousFrameEnergy.current = 0;
    lastBeatTimestamp.current = -Infinity;
    phaseSign.current = 1;
  }, [status?.playing, visualizerLevel, visualizerPhase]);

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
    ]).then(([favoriteValue, settingsValue, backgroundValue]) => {
      if (favoriteValue) setFavorites(JSON.parse(favoriteValue));
      if (backgroundValue) setBackgroundPlayback(JSON.parse(backgroundValue) === true);
      if (settingsValue) {
        const settings = JSON.parse(settingsValue) as { playMode?: PlaybackMode; shuffleEnabled?: boolean };
        const restoredShuffle = settings.shuffleEnabled === true;
        setShuffleEnabled(restoredShuffle);
        setPlayMode(restoredShuffle ? "off" : settings.playMode === "auto" || settings.playMode === "repeat" ? settings.playMode : "off");
      }
    }).catch(() => undefined).finally(() => setSettingsLoaded(true));
  }, []);

  useEffect(() => {
    AsyncStorage.setItem("one.favorites", JSON.stringify(favorites)).catch(() => undefined);
  }, [favorites]);

  useEffect(() => {
    if (!settingsLoaded) return;
    AsyncStorage.setItem("one.playbackSettings", JSON.stringify({ playMode, shuffleEnabled })).catch(() => undefined);
  }, [playMode, shuffleEnabled, settingsLoaded]);

  const currentPlaybackTime = status?.currentTime ?? 0;
  const currentPlaybackDuration = status?.duration ?? 0;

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

  useEffect(() => {
    async function prepare() {
      try {
        const testAudioAsset = Asset.fromModule(TEST_AUDIO_ASSET);
        if (Platform.OS !== "web") await testAudioAsset.downloadAsync();
        const testAudioUri = testAudioAsset.localUri ?? testAudioAsset.uri;
        const embeddedTestMetadata = await readEmbeddedAudioMetadata(testAudioUri);
        const testMetadata = parseTrackMetadata(
          "hahapoison - I Love_Hate Myself [Lyrics x AMV].mp3",
          "hahapoison",
          "I Love_Hate Myself [Lyrics x AMV]",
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
        const samplingPermission = await requestRecordingPermissionsAsync().catch(() => ({ granted: false }));
        setAudioSamplingPermissionGranted(samplingPermission.granted);
        const permission = await MediaLibrary.requestPermissionsAsync(false, ["audio", "video"]);
        if (permission.granted) {
          const result = await MediaLibrary.getAssetsAsync({ first: 100, mediaType: ["audio"], sortBy: ["modificationTime"] });
          const storedCovers = await AsyncStorage.getItem("one.coverCache.v2").catch(() => null);
          let coverCache: Record<string, string> = {};
          try { coverCache = storedCovers ? JSON.parse(storedCovers) : {}; } catch { coverCache = {}; }
          const storedMetadata = await AsyncStorage.getItem("one.metadataCache.v1").catch(() => null);
          let metadataCache: Record<string, { uri: string; title: string; artist: string; coverUri?: string; dominantColor?: string }> = {};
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
                return { id: asset.id, title: cached.title, artist: cached.artist, uri: localUri, duration: asset.duration, assetId: asset.id, coverUri: cached.coverUri ?? coverCache[asset.id], dominantColor: cached.dominantColor } satisfies Track;
              }
              const embedded = await readEmbeddedAudioMetadata(localUri);
              const metadata = parseTrackMetadata(asset.filename, embedded?.artist || (asset as unknown as { artist?: string }).artist, embedded?.title);
              const enrichedTrack = { id: asset.id, title: metadata.title, artist: metadata.artist, uri: localUri, duration: asset.duration, assetId: asset.id, coverUri: embedded?.coverUri ?? coverCache[asset.id], dominantColor: embedded?.dominantColor } satisfies Track;
              metadataCache[asset.id] = { uri: localUri, title: enrichedTrack.title, artist: enrichedTrack.artist, coverUri: enrichedTrack.coverUri, dominantColor: enrichedTrack.dominantColor };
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
        }
      } catch {
        setTracks([]);
      } finally {
        setLoading(false);
      }
    }
    prepare();
  }, []);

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
    setHiddenTrackIds((items) => items.includes(track.id) ? items : [...items, track.id]);
    setFavorites((items) => items.filter((id) => id !== track.id));
    if (activeTrack?.id === track.id) {
      audioPlayer.pause();
      stopLocalVideo();
      setActiveTrack(null);
      setIsExpanded(false);
    }
  }

  async function playTrack(track: Track) {
    try {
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
      setIsExpanded(true);
      audioPlayer.play();
      // Reforça a ativação depois do play: no Android o Visualizer só emite
      // enquanto o ExoPlayer está realmente tocando e com RECORD_AUDIO concedido.
      if (Platform.OS !== "web" && audioSamplingPermissionGranted) audioPlayer.setAudioSamplingEnabled(true);

      const coverUri = await coverPromise;
      if (coverUri) {
        setActiveTrack((current) => current?.id === track.id ? { ...current, coverUri } : current);
        setTracks((current) => current.map((item) => item.id === track.id ? { ...item, coverUri } : item));
      }
    } catch {
      if (track.uri) {
        setActiveTrack(track);
        setIsExpanded(true);
        audioPlayer.play();
      }
    }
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
  const modeAccent = activeTrack && ambientColor ? ambientColor : "#fff";
  const shuffleIconColor = shuffleEnabled && activeTrack && ambientColor ? ambientColor : "#fff";
  const repeatIconColor = playMode === "repeat" ? modeAccent : playMode === "auto" ? lightenHex(modeAccent, 0.2) : "#fff";
  const progressDuration = status?.duration || activeTrack?.duration || 1;
  const displayedCurrentTime = seekPreviewTime ?? status?.currentTime ?? 0;
  const progressPercent = Math.max(0, Math.min(100, (displayedCurrentTime / progressDuration) * 100));

  return (
    <ScreenContainer edges={["top", "bottom", "left", "right"]} containerClassName="bg-black">
      <View style={styles.screen} {...swipeResponder.panHandlers}>
        <AmbientLights cover={activeTrack?.coverUri ? { uri: activeTrack.coverUri } : undefined} color={ambientColor} visualizerLevel={visualizerLevel} visualizerPhase={visualizerPhase} />
        <View style={styles.header}>
          <View style={styles.brand}><Logo size={38} /><Text style={styles.brandName}>one</Text></View>
          <View style={styles.searchBox}>
            <MaterialIcons name="search" size={19} color="#777" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              style={styles.searchInput}
              accessibilityLabel="Pesquisar músicas"
              returnKeyType="search"
            />
          </View>
        </View>
        <View style={styles.tabHeading}>
          <Pressable onPress={() => setActiveTab("library")}><Text style={[styles.heading, activeTab === "library" && styles.headingActive]}>Biblioteca</Text></Pressable>
          <Pressable onPress={() => setActiveTab("favorites")}><Text style={[styles.heading, activeTab === "favorites" && styles.headingActive]}>Favoritas</Text></Pressable>
        </View>
        <DeviceStatusBanner visible={deviceBannerVisible} batteryLevel={batteryLevel} onHidden={hideDeviceBanner} />
        {loading ? <ActivityIndicator color="#fff" style={styles.loader} /> : visibleTracks.length === 0 ? (
          <View style={styles.empty}><Logo size={148} /><Text style={styles.emptyText}>Nenhuma favorita.</Text></View>
        ) : (
          <FlatList data={visibleTracks} keyExtractor={(item) => item.id} contentContainerStyle={styles.list} renderItem={({ item }) => (
            <SwipeToDeleteRow onPress={() => playTrack(item)} onDelete={() => removeTrackFromLibrary(item)}>
              <View style={styles.trackThumb}>{item.coverUri ? <Image source={{ uri: item.coverUri }} style={styles.trackThumbImage} resizeMode="cover" /> : <MaterialIcons name={activeTrack?.id === item.id && status?.playing ? "equalizer" : "play-arrow"} size={19} color="#fff" />}</View>
              <View style={styles.trackInfo}><Text numberOfLines={1} style={styles.trackTitle}>{item.title}</Text><ArtistLabel artist={item.artist} style={styles.trackArtist} /></View>
            </SwipeToDeleteRow>
          )} />
        )}
        {activeTrack && !isExpanded && <Pressable onPress={() => setIsExpanded(true)} style={styles.miniPlayer}><Animated.View style={[styles.miniCover, { transform: [{ rotate: spin }] }]}><Image source={activeCover} style={styles.miniCoverImage} resizeMode="cover" /></Animated.View><View style={styles.miniInfo}><Text numberOfLines={1} style={styles.trackTitle}>{activeTrack.title}</Text><ArtistLabel artist={activeTrack.artist} style={styles.trackArtist} /></View><Pressable onPress={togglePlay} hitSlop={12}><MaterialIcons name={status?.playing ? "pause" : "play-arrow"} size={26} color="#fff" /></Pressable></Pressable>}

      </View>
      <Modal visible={isExpanded} animationType="slide" onRequestClose={() => setIsExpanded(false)}>
        <View style={[styles.playerScreen, isLandscape && styles.playerScreenLandscape, { paddingTop: 0, paddingLeft: isLandscape ? Math.max(72, insets.left + 22) : undefined, paddingRight: isLandscape ? Math.max(72, insets.right + 22) : undefined }]}><AmbientLights cover={activeTrack?.coverUri ? { uri: activeTrack.coverUri } : undefined} color={ambientColor} visualizerLevel={visualizerLevel} visualizerPhase={visualizerPhase} /><View style={[styles.playerColumn, isLandscape && styles.playerColumnLandscape]}><View style={[styles.playerTopBar, isLandscape && styles.playerTopBarLandscape]}><Pressable onPress={() => setIsExpanded(false)} style={[styles.closeButton, isLandscape && styles.closeButtonLandscape]} hitSlop={15} accessibilityLabel="Fechar player"><MaterialIcons name="keyboard-arrow-down" size={30} color="#fff" /></Pressable></View>
          {activeTrack && <>
            <Animated.View style={[styles.cover, isLandscape && styles.coverLandscape, { marginTop: playerTopInset }, isLandscape && { width: landscapeCoverSize, height: landscapeCoverSize, borderRadius: landscapeCoverSize / 2 }, { transform: [{ rotate: spin }] }]}><Image source={activeCover} style={styles.coverImage} resizeMode="cover" /></Animated.View>
            <View style={[styles.playerMetaRow, isLandscape && styles.playerMetaRowLandscape]}><View style={styles.playerMeta}><Text numberOfLines={1} style={styles.playerTitle}>{activeTrack.title}</Text><ArtistLabel artist={activeTrack.artist} style={styles.playerArtist} /></View><Pressable onPress={() => Linking.openURL(INSTAGRAM_URL)} hitSlop={12} accessibilityLabel="Instagram @onexxe" style={styles.instagramButton}><MaterialCommunityIcons name="instagram" size={31} color="#fff" /></Pressable></View>
            <View style={[styles.progressArea, isLandscape && styles.progressAreaLandscape]} {...seekResponder.panHandlers}><View onLayout={(event) => { progressWidth.current = Math.max(1, event.nativeEvent.layout.width); }} style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progressPercent}%` }]} /><View pointerEvents="none" style={[styles.progressThumb, { left: `${progressPercent}%` }]} /></View><View style={styles.timeRow}><Text style={styles.timeText}>{formatTime(displayedCurrentTime)}</Text><Text style={styles.timeText}>{formatTime(progressDuration)}</Text></View></View>
            <View style={[styles.controls, isLandscape && styles.controlsLandscape]}>
              <Pressable
                onPress={toggleShuffle}
                accessibilityLabel={shuffleEnabled ? "Desativar modo aleatório" : "Ativar modo aleatório"}
                style={[styles.modeButton, isLandscape && styles.modeButtonLandscape, shuffleEnabled && styles.modeButtonActive]}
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
                style={[styles.modeButton, isLandscape && styles.modeButtonLandscape, styles.repeatButton, isLandscape && styles.repeatButtonLandscape, playMode !== "off" && styles.modeButtonActive]}
              >
                <RepeatModeIcon once={playMode === "repeat"} color={repeatIconColor} />
              </Pressable>
            </View>
            {!isLandscape && <FlatList data={visibleTracks} keyExtractor={(item) => item.id} style={styles.portraitQueue} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false} renderItem={({ item }) => (
              <SwipeToDeleteRow onPress={() => playTrack(item)} onDelete={() => removeTrackFromLibrary(item)}>
                <View style={styles.trackThumb}>{item.coverUri ? <Image source={{ uri: item.coverUri }} style={styles.trackThumbImage} resizeMode="cover" /> : <MaterialIcons name={activeTrack?.id === item.id && status?.playing ? "equalizer" : "play-arrow"} size={19} color="#fff" />}</View>
                <View style={styles.trackInfo}><Text numberOfLines={1} style={styles.trackTitle}>{item.title}</Text><ArtistLabel artist={item.artist} style={styles.trackArtist} /></View>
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
                <SwipeToDeleteRow onPress={() => playTrack(item)} onDelete={() => removeTrackFromLibrary(item)}>
                  <View style={styles.trackThumb}>{item.coverUri ? <Image source={{ uri: item.coverUri }} style={styles.trackThumbImage} resizeMode="cover" /> : <MaterialIcons name={activeTrack?.id === item.id && status?.playing ? "equalizer" : "play-arrow"} size={19} color="#fff" />}</View>
                  <View style={styles.trackInfo}><Text numberOfLines={1} style={styles.trackTitle}>{item.title}</Text><ArtistLabel artist={item.artist} style={styles.trackArtist} /></View>
                </SwipeToDeleteRow>
              )} />
            )}
          </View>}
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000" }, deviceStatusBanner: { position: "absolute", top: 68, right: 18, zIndex: 20, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 16, backgroundColor: "#202020", borderWidth: 1, borderColor: "#383838" }, deviceStatusText: { color: "#fff", fontSize: 12, fontWeight: "700" }, swipeRowContainer: { position: "relative", overflow: "hidden" }, deleteReveal: { position: "absolute", left: 0, top: 0, bottom: 0, width: 150, alignItems: "flex-end", justifyContent: "center", paddingRight: 22, backgroundColor: "#3a1717" }, header: { width: "100%", minWidth: 0, height: 76, paddingHorizontal: 22, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, searchBox: { flexGrow: 0, flexShrink: 0, width: 190, maxWidth: 190, height: 42, paddingHorizontal: 10, borderRadius: 12, backgroundColor: "#151515", flexDirection: "row", alignItems: "center", gap: 7, overflow: "hidden" }, searchInput: { flex: 1, minWidth: 0, height: 42, color: "#fff", backgroundColor: "transparent", borderWidth: 0, paddingHorizontal: 0, paddingVertical: 0, fontSize: 15, lineHeight: 21, textAlign: "left", textAlignVertical: "center", includeFontPadding: false }, brand: { flexDirection: "row", alignItems: "center", gap: 10 }, brandName: { color: "#fff", fontSize: 22, fontWeight: "700", letterSpacing: -0.5 },   tabHeading: { flexDirection: "row", gap: 24, paddingHorizontal: 22, paddingBottom: 16 }, heading: { color: "#555", fontSize: 16, fontWeight: "700" }, headingActive: { color: "#fff" }, list: { paddingBottom: 110 }, loader: { marginTop: 80 }, trackRow: { minHeight: 76, paddingHorizontal: 22, paddingVertical: 12, flexDirection: "row", alignItems: "center", borderBottomColor: "#101010", borderBottomWidth: 1, gap: 15 }, trackThumb: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#151515", alignItems: "center", justifyContent: "center", overflow: "hidden" }, trackThumbImage: { width: "100%", height: "100%" }, trackInfo: { flex: 1, minWidth: 0 }, artistLabel: { minWidth: 0, flexShrink: 1 }, trackTitle: { color: "#f5f5f5", fontSize: 15, fontWeight: "700" }, trackArtist: { color: "#777", fontSize: 13, marginTop: 4 }, empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 120 }, emptyText: { color: "#777", marginTop: 18, fontSize: 14 }, bottomBar: { position: "absolute", bottom: 0, left: 0, right: 0, height: 82, paddingBottom: 12, backgroundColor: "#000", borderTopColor: "#111", borderTopWidth: 1, flexDirection: "row", justifyContent: "space-around", alignItems: "center" }, bottomItem: { alignItems: "center", gap: 3, minWidth: 110 }, bottomText: { color: "#666", fontSize: 12 }, bottomTextActive: { color: "#fff" }, miniPlayer: { position: "absolute", left: 12, right: 12, bottom: 84, padding: 10, backgroundColor: "#151515", borderRadius: 12, flexDirection: "row", alignItems: "center", gap: 10 }, miniCover: { width: 44, height: 44, borderRadius: 22, overflow: "hidden", backgroundColor: "#202020" }, miniCoverImage: { width: "100%", height: "100%" }, miniInfo: { flex: 1 },   playerScreen: { flex: 1, backgroundColor: "#000", paddingTop: 0, paddingHorizontal: 20, overflow: "hidden" }, playerScreenLandscape: { flexDirection: "row", gap: 24, paddingTop: 0, paddingBottom: 8, paddingHorizontal: 0 }, playerColumn: { flex: 1, minWidth: 0 }, playerColumnLandscape: { maxWidth: 560, justifyContent: "flex-start", minHeight: 0 }, landscapeRail: { flex: 1, minWidth: 0, borderLeftWidth: 1, borderLeftColor: "#171717", paddingLeft: 22, paddingTop: 8, paddingBottom: 0 }, landscapeInfoPanel: { flex: 1, justifyContent: "center" }, landscapeTrackRow: { paddingHorizontal: 8 }, playerTopBar: { height: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, playerTopBarLandscape: { height: 36 }, closeButton: { height: 40, width: 40, alignItems: "flex-start", justifyContent: "center" }, closeButtonLandscape: { transform: [{ translateY: 0 }] }, infoButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "#111", borderWidth: 1, borderColor: "#2c2c2c" }, infoButtonActive: { backgroundColor: "#242424", borderColor: "#555" }, cover: { alignSelf: "center", width: 290, height: 290, borderRadius: 145, backgroundColor: "#151515", marginTop: 10, overflow: "hidden", shadowColor: "#fff", shadowOpacity: 0.08, shadowRadius: 30, shadowOffset: { width: 0, height: 0 } }, coverImage: { width: "100%", height: "100%" }, coverLandscape: { width: 220, height: 220, borderRadius: 110, marginTop: 0 }, playerMetaRow: { marginTop: 24, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }, playerMeta: { flex: 1 }, playerMetaRowLandscape: { marginTop: 10, gap: 10 }, playerTitle: { color: "#fff", fontSize: 22, fontWeight: "800" }, playerArtist: { color: "#777", fontSize: 15, marginTop: 8 }, instagramButton: { width: 42, height: 42, alignItems: "center", justifyContent: "center" }, progressArea: { marginTop: 18 }, progressAreaLandscape: { marginTop: 10 }, progressTrack: { height: 4, borderRadius: 2, backgroundColor: "#383838", overflow: "visible" }, progressFill: { height: 4, borderRadius: 2, backgroundColor: "#fff" }, progressThumb: { position: "absolute", top: -3, marginLeft: -5, width: 10, height: 10, borderRadius: 5, backgroundColor: "#fff" }, timeRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 }, timeText: { color: "#777", fontSize: 11 }, trackInfoPanel: { marginTop: 24, paddingTop: 16, paddingBottom: 4, borderTopWidth: 1, borderTopColor: "#171717" }, infoEyebrow: { color: "#666", fontSize: 10, letterSpacing: 1.2, fontWeight: "700" }, infoTitle: { color: "#fff", fontSize: 17, fontWeight: "700", marginTop: 8 }, infoArtist: { color: "#888", fontSize: 14, marginTop: 5 }, infoMetaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 14 }, infoMetaLabel: { color: "#666", fontSize: 12 },   infoMetaValue: { color: "#aaa", fontSize: 12 }, youtubeLoader: { marginTop: 18 },   youtubeFrame: { width: "100%", aspectRatio: 16 / 9, marginTop: 14, borderRadius: 14, overflow: "hidden", backgroundColor: "#171717" }, localVideo: { width: "100%", height: "100%", backgroundColor: "#171717" }, youtubeWebView: { flex: 1, backgroundColor: "#171717" }, youtubeLink: { alignSelf: "flex-start", marginTop: 14, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: "#555" }, youtubeLinkText: { color: "#fff", fontSize: 13, fontWeight: "700" }, youtubeUnavailable: { color: "#666", fontSize: 12, marginTop: 16 }, controlsLandscape: { marginTop: "auto", paddingHorizontal: 6, paddingBottom: 0 }, portraitQueue: { flex: 1, minHeight: 0, marginTop: 12 }, controls: {
 marginTop: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, playButton: { width: 72, height: 72, borderRadius: 36, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }, playButtonLandscape: { width: 64, height: 64, borderRadius: 32 }, skipButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" }, skipButtonLandscape: { width: 36, height: 36 }, modeButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" }, modeButtonLandscape: { width: 40, height: 40 }, modeButtonActive: { backgroundColor: "transparent" }, repeatButton: { width: 44, height: 44, borderRadius: 22 }, repeatButtonLandscape: { width: 40, height: 40, borderRadius: 20 }, repeatIcon: { width: 30, height: 30, alignItems: "center", justifyContent: "center" }, repeatOneBadge: { position: "absolute", right: 2, bottom: 1, fontSize: 10, lineHeight: 11, fontWeight: "800" }, queue: { marginTop: 18 }, queueRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomColor: "#111", borderBottomWidth: 1 }, queueThumb: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#151515", alignItems: "center", justifyContent: "center", overflow: "hidden" }, queueThumbImage: { width: "100%", height: "100%" },   ambientOne: { position: "absolute", width: 260, height: 260, borderRadius: 130, backgroundColor: "rgba(16,16,16,0.38)", top: 4, left: 0 }, ambientTwo: { position: "absolute", width: 260, height: 260, borderRadius: 130, backgroundColor: "rgba(21,21,21,0.32)", bottom: -44, left: 0 },
});
