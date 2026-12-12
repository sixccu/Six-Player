import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const lyricsSource = readFileSync("components/player-lyrics.tsx", "utf8");
const folderSource = readFileSync("components/folder-selection-sheet.tsx", "utf8");

describe("v13: interação e sincronização", () => {
  it("deixa o campo de pesquisa acima do fechamento de fundo", () => {
    expect(playerSource).toContain('pointerEvents={searchOpen ? "none" : "auto"}');
    expect(playerSource).toContain('zIndex: 20, elevation: 20');
  });

  it("faz as folhas entrarem e retornarem sem overshoot", () => {
    expect(folderSource).toContain("Animated.timing(translateY");
    expect(playerSource).toContain("Animated.timing(actionSheetEntrance");
    expect(playerSource).toContain('animationType="none"');
  });

  it("publica imediatamente a faixa da transição nativa", () => {
    expect(playerSource).toContain("audioPlayer.onTrackChanged((payload)");
    expect(playerSource).toContain("syncMediaControlMetadata(current, current.duration || 0)");
  });

  it("salva snapshot e revisa assinatura para encontrar músicas novas", () => {
    expect(playerSource).toContain('one.librarySnapshot.v1');
    expect(playerSource).toContain("asset.modificationTime");
    expect(playerSource).toContain("refreshLibraryRef.current(false)");
  });

  it("mantém o texto do equalizador em minúsculas", () => {
    expect(playerSource).toContain(">six equalizer</DpiScaledText>");
  });

  it("espera dois segundos e centraliza as letras suavemente", () => {
    expect(lyricsSource).toContain("new Animated.Value(1)");
    expect(lyricsSource).toContain("duration: 700");
    expect(lyricsSource).toContain("}, 2000);");
  });
});
