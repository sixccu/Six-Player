import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getEstimatedLyricWords, getLyricWordTokens } from "../lib/lyrics-parser";
import { getNativeRepeatMode } from "../lib/playback-modes";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const lyricsSource = readFileSync("components/player-lyrics.tsx", "utf8");
const lyricsCascadeSource = readFileSync("lib/lyrics-cascade.ts", "utf8");
const folderSheetSource = readFileSync("components/folder-selection-sheet.tsx", "utf8");
const serviceSource = readFileSync("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackService.kt", "utf8");
const moduleSource = readFileSync("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixMedia3Module.kt", "utf8");
const adapterSource = readFileSync("lib/media3-player.ts", "utf8");
const starIcon = readFileSync("modules/six-media3/android/src/main/res/drawable/ic_notification_favorite.xml", "utf8");

describe("v12: notificação", () => {
  it("usa estrela cheia quando a faixa é favorita e contorno quando não é", () => {
    expect(starIcon).toContain("M12,17.27L18.18,21L16.54,13.97L22,9.24L14.81,8.62L12,2L9.19,8.62L2,9.24L7.46,13.97L5.82,21Z");
    expect(starIcon).not.toContain("M12,20.6L10.75,19.45");
    expect(serviceSource).toContain("if (isFavorite) R.drawable.ic_notification_favorite else R.drawable.ic_notification_favorite_off");
    expect(serviceSource).toContain('const val SET_FAVORITE_COMMAND = "SIX_SET_FAVORITE"');
    expect(moduleSource).toContain('AsyncFunction("setFavorite")');
    expect(adapterSource).toContain("async setFavorite(value: boolean)");
  });

  it("o X só dispensa o aviso, sem parar o áudio", () => {
    expect(serviceSource).toContain("notificationDismissed = true");
    expect(serviceSource).toContain("stopForeground(STOP_FOREGROUND_REMOVE)");
    const closeBlock = serviceSource.slice(serviceSource.indexOf("closeCommand.customAction ->"), serviceSource.indexOf("SET_FAVORITE_COMMAND ->"));
    expect(closeBlock).not.toContain("player.pause()");
    expect(closeBlock).not.toContain("stopSelf");
  });

  it("a fila nativa leva a pasta inteira e o modo 'só esta música' para no fim", () => {
    expect(playerSource).toContain("const queueTracks = playlistTracks.length > 0 ? playlistTracks : [{ ...track, uri: resolvedUri }];");
    expect(moduleSource).toContain("sendStopAfter(player, safeRepeat == Player.REPEAT_MODE_OFF)");
    expect(serviceSource).toContain("if (stopAfterTrack && reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO)");
    expect(serviceSource).toContain("player.seekTo(previousIndex, (duration - 200L).coerceAtLeast(0L))");
  });

  it("trocar o 🔁 não remonta a fila", () => {
    expect(playerSource).not.toContain("configureNativeQueueRef.current(current, current.uri, playMode, {");
    expect(playerSource).toContain("void audioPlayer.setRepeatMode(getNativeRepeatMode(playMode));");
    expect(getNativeRepeatMode("off")).toBe(0);
    expect(getNativeRepeatMode("repeat")).toBe(1);
    expect(getNativeRepeatMode("auto")).toBe(2);
  });
});

describe("v12: letras", () => {
  it("o branco acompanha as palavras mesmo sem marcação por palavra", () => {
    expect(getLyricWordTokens("Vai tomando, vai tomando.")).toEqual(["Vai ", "tomando, ", "vai ", "tomando."]);
    const words = getEstimatedLyricWords("Vai tomando, vai tomando.", 10, 14);
    expect(words).toHaveLength(4);
    expect(words[0].time).toBe(10);
    expect(words[3].time).toBeGreaterThan(11);
    expect(words[3].time).toBeLessThan(14);
  });

  it("texto alinhado à esquerda com a capa e sem faixa de recorte grande", () => {
    expect(lyricsSource).toContain('textAlign: "left"');
    expect(lyricsSource).not.toContain('textAlign: "center", flexShrink: 1');
    expect(lyricsSource).toContain("paddingHorizontal: textInset");
    expect(playerSource).toContain("const lyricsClipTop = getLyricsTopClip(lyricsPanelHeight);");
    expect(lyricsCascadeSource).toContain("return 0;");
  });

  it("ao parar de rolar as letras esperam e centralizam suavemente", () => {
    expect(lyricsSource).toContain("const settleManualScroll = useCallback(");
    expect(lyricsSource).toContain("duration: 700");
    expect(lyricsSource).toContain("const nextTarget = getLyricsCenteredScrollOffset(layout.y + layout.height / 2, viewportHeight.current, maxScroll)");
    expect(lyricsSource).toContain("}, 3000);");
  });
});

describe("v12: exclusão e aparência", () => {
  it("excluir apaga o arquivo do aparelho", () => {
    expect(playerSource).toContain("await MediaLibrary.deleteAssetsAsync(assetIds);");
    expect(playerSource).toContain("FileSystem.deleteAsync(track.uri, { idempotent: true })");
  });

  it("a folha de pastas é 100% escura com textos na cor da capa", () => {
    expect(folderSheetSource).toContain('backgroundColor: "#0A0A0A"');
    expect(folderSheetSource).toContain('style={[styles.title, { color: accentColor }]}');
    expect(folderSheetSource).toContain('backgroundColor: "#121212"');
  });

  it("a playlist ganha o mesmo recorte escuro dos controles das letras", () => {
    expect(playerSource).toContain("playlistControlsInset");
    expect(playerSource).toContain('activeListMode === "playlist" && !isLandscape && (');
    expect(playerSource).toContain("playlistControlsBackdrop");
  });

  it("o logo do Six equalizer acompanha o tamanho do texto", () => {
    expect(playerSource).toContain("width: 16 * dpiScale, height: 16 * dpiScale");
  });
});

describe("v12: retorno ao app", () => {
  it("restaura a tela que estava aberta quando o Android encerra o processo", () => {
    expect(playerSource).toContain('AsyncStorage.getItem("one.uiState.v1")');
    expect(playerSource).toContain("const restorePlayerUi = () => {");
    expect(playerSource).toContain("openPlayer();");
    expect(playerSource).toContain('panel: showLyricsRef.current ? "lyrics" : playerListModeRef.current === "playlist" ? "playlist" : null');
  });

  it("não inventa nomes: sufixos de tag não sobrescrevem o nome do arquivo", () => {
    expect(playerSource).toContain("function pickTrackTitle(cleanFilename: string, metadataTitle?: string)");
    expect(playerSource).toContain("if (tagWithoutBrackets === file) return cleanTrackTitle(cleanFilename);");
  });
});
