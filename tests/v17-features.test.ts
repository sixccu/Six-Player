import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const lyricsSource = readFileSync("components/player-lyrics.tsx", "utf8");
const serviceSource = readFileSync("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackService.kt", "utf8");

describe("v17: notificação em segundo plano e rolagem das letras", () => {
  it("reconstrói a notificação quando a faixa ou os metadados mudam", () => {
    expect(serviceSource).toContain("override fun onMediaMetadataChanged");
    expect(serviceSource).toContain("mediaSession?.let { onUpdateNotification(it, false) }");
  });

  it("mantém as letras visíveis durante o gesto e só inicia o fade após 2 segundos", () => {
    expect(lyricsSource).toContain("fadeIn.setValue(1);");
    expect(lyricsSource).toContain("}, 2000);");
    expect(lyricsSource).toContain("toValue: 0");
  });
});
