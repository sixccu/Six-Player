import { requireNativeModule } from "expo-modules-core";
import { useCallback, useSyncExternalStore } from "react";
import { Platform } from "react-native";

/**
 * Camada JS do player Media3 (ExoPlayer).
 *
 * O controle real mora no `SixPlaybackService` (Kotlin): aqui só enviamos
 * comandos e ouvimos o estado. A API imita a do expo-audio que o app usava
 * (`play`, `pause`, `seekTo`, `currentStatus`, `setNativeQueue`...) para que a
 * interface não precise conhecer o motor por baixo.
 */

export type Media3PlaybackState = "idle" | "buffering" | "ready" | "ended";

export type Media3Status = {
  isLoaded: boolean;
  /** Intenção do ExoPlayer: pode ser true enquanto o seek/buffer ainda prepara o áudio. */
  playWhenReady: boolean;
  playing: boolean;
  currentTime: number;
  duration: number;
  buffered: number;
  isBuffering: boolean;
  playbackState: Media3PlaybackState;
  mediaItemIndex: number;
  mediaItemUri: string;
  mediaItemId: string;
  mediaItemTitle: string;
  mediaItemArtist: string;
  didJustFinish: boolean;
};

export type AudioSample = {
  channels: { frames: number[] }[];
  timestamp: number;
};

type NativeStatusPayload = {
  isLoaded?: boolean;
  playWhenReady?: boolean;
  playing?: boolean;
  currentTime?: number;
  duration?: number;
  buffered?: number;
  isBuffering?: boolean;
  state?: string;
  mediaItemIndex?: number;
  mediaItemUri?: string;
  mediaItemId?: string;
  mediaItemTitle?: string;
  mediaItemArtist?: string;
};

type TrackChangedPayload = { index?: number; id?: string; uri?: string };

type SixMedia3NativeModule = {
  connect(): Promise<boolean>;
  setQueue(queueJson: string, startIndex: number, autoPlay: boolean, repeatMode: number, startPositionSeconds: number): Promise<boolean>;
  replace(uri: string, autoPlay: boolean): Promise<boolean>;
  play(): Promise<boolean>;
  pause(): Promise<boolean>;
  stop(): Promise<boolean>;
  seekTo(seconds: number): Promise<boolean>;
  setVolume(value: number): Promise<boolean>;
  setPlaybackSpeed(rate: number): Promise<boolean>;
  setRepeatMode(mode: number): Promise<boolean>;
  skipToNext(): Promise<boolean>;
  skipToPrevious(): Promise<boolean>;
  updateMetadata(title: string, artist: string, artwork: string, mediaId: string): Promise<boolean>;
  getStatus(): Promise<NativeStatusPayload>;
  setAudioSamplingEnabled(enabled: boolean): Promise<boolean>;
  setProgressUpdatesEnabled(enabled: boolean): Promise<boolean>;
  isIgnoringBatteryOptimizations(): Promise<boolean>;
  requestIgnoreBatteryOptimizations(): Promise<boolean>;
  addListener(event: string, listener: (payload: never) => void): { remove(): void };
};

export const IDLE_STATUS: Media3Status = {
  isLoaded: false,
  playWhenReady: false,
  playing: false,
  currentTime: 0,
  duration: 0,
  buffered: 0,
  isBuffering: false,
  playbackState: "idle",
  mediaItemIndex: -1,
  mediaItemUri: "",
  mediaItemId: "",
  mediaItemTitle: "",
  mediaItemArtist: "",
  didJustFinish: false,
};

function loadNativeModule(): SixMedia3NativeModule | null {
  if (Platform.OS !== "android") return null;
  try {
    return requireNativeModule<SixMedia3NativeModule>("SixMedia3");
  } catch {
    // Expo Go e web não têm o módulo nativo; o app mostra a biblioteca mesmo assim.
    return null;
  }
}

const nativeModule = loadNativeModule();

export const isMedia3Available = nativeModule !== null;

type StatusListener = (status: Media3Status) => void;
type SampleListener = (sample: AudioSample) => void;
type Subscription = { remove(): void };

function normalizeState(value: string | undefined): Media3PlaybackState {
  if (value === "buffering" || value === "ready" || value === "ended") return value;
  return "idle";
}

function toStatus(payload: NativeStatusPayload | null | undefined, previous: Media3Status): Media3Status {
  if (!payload) return previous;
  const duration = Number.isFinite(payload.duration) ? Number(payload.duration) : 0;
  const currentTime = Number.isFinite(payload.currentTime) ? Number(payload.currentTime) : 0;
  const playbackState = normalizeState(payload.state);
  return {
    isLoaded: payload.isLoaded === true,
    playWhenReady: payload.playWhenReady ?? payload.playing ?? previous.playWhenReady,
    playing: payload.playing === true,
    currentTime,
    duration,
    buffered: Number.isFinite(payload.buffered) ? Number(payload.buffered) : 0,
    isBuffering: payload.isBuffering === true || playbackState === "buffering",
    playbackState,
    mediaItemIndex: Number.isInteger(payload.mediaItemIndex) ? Number(payload.mediaItemIndex) : -1,
    mediaItemUri: payload.mediaItemUri ?? "",
    mediaItemId: payload.mediaItemId ?? previous.mediaItemId,
    mediaItemTitle: payload.mediaItemTitle ?? previous.mediaItemTitle,
    mediaItemArtist: payload.mediaItemArtist ?? previous.mediaItemArtist,
    didJustFinish: playbackState === "ended",
  };
}

export class SixMedia3Player {
  private status: Media3Status = IDLE_STATUS;
  private statusListeners = new Set<StatusListener>();
  private sampleListeners = new Set<SampleListener>();
  private trackListeners = new Set<(payload: TrackChangedPayload) => void>();
  private endListeners = new Set<() => void>();
  private favoriteToggleListeners = new Set<() => void>();
  private connected = false;
  private connecting: Promise<boolean> | null = null;
  private volumeValue = 1;
  private samplingEnabled = false;
  private progressUpdatesEnabled = true;
  private subscriptions: Subscription[] = [];
  private eventBindings = false;

  get available() {
    return nativeModule !== null;
  }

  get currentStatus(): Media3Status {
    return this.status;
  }

  get duration(): number {
    return this.status.duration;
  }

  get volume(): number {
    return this.volumeValue;
  }

  set volume(value: number) {
    const normalized = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1));
    this.volumeValue = normalized;
    void nativeModule?.setVolume(normalized).catch(() => undefined);
  }

  /** expo-audio expunha isso; o Media3 já corrige o tom por conta própria. */
  shouldCorrectPitch = false;

  async connect(): Promise<boolean> {
    if (!nativeModule) return false;
    if (this.connected) return true;
    if (this.connecting) return this.connecting;
    this.bindEvents();
    this.connecting = nativeModule
      .connect()
      .then((result) => {
        this.connected = result === true;
        return this.connected;
      })
      .catch(() => false)
      .finally(() => {
        this.connecting = null;
      });
    return this.connecting;
  }

  async refreshStatus(): Promise<Media3Status> {
    if (!nativeModule) return this.status;
    try {
      const payload = await nativeModule.getStatus();
      this.applyStatus(payload);
    } catch {
      // O serviço pode ter sido encerrado pelo sistema; a UI continua no último estado.
    }
    return this.status;
  }

  async setNativeQueue(
    queueJson: string,
    startIndex: number,
    repeatMode: number,
    options: { autoPlay?: boolean; startPosition?: number } = {},
  ): Promise<boolean> {
    if (!nativeModule) return false;
    const ready = await this.connect();
    if (!ready) return false;
    try {
      const autoPlay = options.autoPlay !== false;
      const startPosition = Number.isFinite(options.startPosition) ? Math.max(0, Number(options.startPosition)) : 0;
      return await nativeModule.setQueue(queueJson, Math.max(0, startIndex), autoPlay, repeatMode, startPosition);
    } catch {
      return false;
    }
  }

  async replace(source: { uri: string } | string, autoPlay = true): Promise<boolean> {
    if (!nativeModule) return false;
    const ready = await this.connect();
    if (!ready) return false;
    const uri = typeof source === "string" ? source : source.uri;
    try {
      return await nativeModule.replace(uri, autoPlay);
    } catch {
      return false;
    }
  }

  async play(): Promise<boolean> {
    if (!nativeModule) return false;
    if (!(await this.connect())) return false;
    try {
      return (await nativeModule.play()) === true;
    } catch {
      return false;
    }
  }

  async pause(): Promise<boolean> {
    if (!nativeModule) return false;
    try {
      return (await nativeModule.pause()) === true;
    } catch {
      return false;
    }
  }

  async stop(): Promise<void> {
    if (!nativeModule) return;
    await nativeModule.stop().catch(() => undefined);
    this.applyStatus({ ...this.status, playing: false, state: "idle" });
  }

  async seekTo(seconds: number): Promise<void> {
    if (!nativeModule) return;
    const target = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
    await nativeModule.seekTo(target).catch(() => undefined);
  }

  async updateMetadata(metadata: { title: string; artist: string; artwork?: string; mediaId?: string }): Promise<void> {
    if (!nativeModule) return;
    await nativeModule
      .updateMetadata(metadata.title, metadata.artist, metadata.artwork ?? "", metadata.mediaId ?? "")
      .catch(() => undefined);
  }

  setPlaybackRate(rate: number): void {
    void nativeModule?.setPlaybackSpeed(rate).catch(() => undefined);
  }

  setAudioSamplingEnabled(enabled: boolean): void {
    if (this.samplingEnabled === enabled) return;
    this.samplingEnabled = enabled;
    // Sem ninguém ouvindo, o nativo não precisa montar o evento a cada 70 ms.
    void nativeModule?.setAudioSamplingEnabled(enabled).catch(() => undefined);
  }

  setProgressUpdatesEnabled(enabled: boolean): void {
    if (this.progressUpdatesEnabled === enabled) return;
    this.progressUpdatesEnabled = enabled;
    void nativeModule?.setProgressUpdatesEnabled(enabled).catch(() => undefined);
  }

  addListener(event: "playbackStatusUpdate", listener: StatusListener): Subscription;
  addListener(event: "audioSampleUpdate", listener: SampleListener): Subscription;
  addListener(event: "queueEnded", listener: () => void): Subscription;
  addListener(event: "favoriteToggle", listener: () => void): Subscription;
  addListener(event: string, listener: (...args: never[]) => void): Subscription {
    if (event === "playbackStatusUpdate") {
      this.statusListeners.add(listener as StatusListener);
      listener(this.status as never);
      return { remove: () => this.statusListeners.delete(listener as StatusListener) };
    }
    if (event === "audioSampleUpdate") {
      this.sampleListeners.add(listener as SampleListener);
      return { remove: () => this.sampleListeners.delete(listener as SampleListener) };
    }
    if (event === "queueEnded") {
      this.endListeners.add(listener as () => void);
      return { remove: () => this.endListeners.delete(listener as () => void) };
    }
    if (event === "favoriteToggle") {
      this.favoriteToggleListeners.add(listener as () => void);
      return { remove: () => this.favoriteToggleListeners.delete(listener as () => void) };
    }
    return { remove: () => undefined };
  }

  onTrackChanged(listener: (payload: TrackChangedPayload) => void): Subscription {
    this.trackListeners.add(listener);
    return { remove: () => this.trackListeners.delete(listener) };
  }

  private applyStatus(payload: NativeStatusPayload) {
    const next = toStatus(payload, this.status);
    const changed = next.currentTime !== this.status.currentTime
      || next.playWhenReady !== this.status.playWhenReady
      || next.playing !== this.status.playing
      || next.duration !== this.status.duration
      || next.isLoaded !== this.status.isLoaded
      || next.playbackState !== this.status.playbackState
      || next.mediaItemIndex !== this.status.mediaItemIndex
      || next.mediaItemUri !== this.status.mediaItemUri
      || next.mediaItemId !== this.status.mediaItemId
      || next.mediaItemTitle !== this.status.mediaItemTitle
      || next.mediaItemArtist !== this.status.mediaItemArtist;
    this.status = next;
    if (!changed) return;
    this.statusListeners.forEach((listener) => listener(next));
  }

  private bindEvents() {
    if (this.eventBindings || !nativeModule) return;
    this.eventBindings = true;
    this.subscriptions.push(
      nativeModule.addListener("onProgress", (payload: NativeStatusPayload) => this.applyStatus(payload)),
      nativeModule.addListener("onPlaybackState", (payload: NativeStatusPayload) => this.applyStatus(payload)),
      nativeModule.addListener("onTrackChanged", (payload: TrackChangedPayload) => {
        this.trackListeners.forEach((listener) => listener(payload));
      }),
      nativeModule.addListener("onQueueEnded", () => {
        // STATE_ENDED também precisa derrubar playWhenReady. Manter o valor
        // anterior aqui deixa a UI otimista despausada enquanto a notificação
        // já mostra pausa.
        this.applyStatus({ ...this.status, playing: false, playWhenReady: false, state: "ended" });
        this.endListeners.forEach((listener) => listener());
      }),
      nativeModule.addListener("onAudioSample", (payload: AudioSample) => {
        if (!this.samplingEnabled) return;
        this.sampleListeners.forEach((listener) => listener(payload));
      }),
      nativeModule.addListener("onFavoriteToggle", () => {
        this.favoriteToggleListeners.forEach((listener) => listener());
      }),
    );
  }
}

let playerInstance: SixMedia3Player | null = null;

export function getSixMedia3Player(): SixMedia3Player {
  if (!playerInstance) playerInstance = new SixMedia3Player();
  return playerInstance;
}

export function useMedia3Status(player: SixMedia3Player): Media3Status {
  // A assinatura fica estável entre renders: o status chega ~6 vezes por
  // segundo e recriar o listener a cada frame custaria caro.
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const subscription = player.addListener("playbackStatusUpdate", () => onStoreChange());
      return () => subscription.remove();
    },
    [player],
  );
  const getSnapshot = useCallback(() => player.currentStatus, [player]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Perguntas ao Android sobre a isenção de bateria (usadas pelo pedido direto). */
export async function isIgnoringBatteryOptimizations(): Promise<boolean> {
  if (!nativeModule) return false;
  try {
    return await nativeModule.isIgnoringBatteryOptimizations();
  } catch {
    return false;
  }
}

export async function requestIgnoreBatteryOptimizations(): Promise<boolean> {
  if (!nativeModule) return false;
  try {
    return await nativeModule.requestIgnoreBatteryOptimizations();
  } catch {
    return false;
  }
}
