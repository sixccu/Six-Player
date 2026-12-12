import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const lyricsSource = readFileSync("components/player-lyrics.tsx", "utf8");
const motionSource = readFileSync("lib/lyrics-motion.ts", "utf8");
const cascadeSource = readFileSync("lib/lyrics-cascade.ts", "utf8");
const serviceSource = readFileSync("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixPlaybackService.kt", "utf8");
const moduleSource = readFileSync("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixMedia3Module.kt", "utf8");

describe("v14: notificação, playlist e letras", () => {
  it("atualiza os comandos da notificação após a fila ficar disponível", () => {
    expect(serviceSource).toContain("onTimelineChanged");
    expect(serviceSource).toContain("session.setMediaButtonPreferences(notificationButtons())");
    expect(moduleSource.indexOf("player.prepare()")).toBeLessThan(moduleSource.indexOf("SHOW_NOTIFICATION_COMMAND"));
  });

  it("deixa a playlist sem recorte nem controles do player", () => {
    expect(playerSource).not.toContain("playlistControlsBackdrop");
    expect(playerSource).toContain("!activeListMode && <Animated.View");
    expect(playerSource).toContain("paddingBottom: 24");
  });

  it("remove o recorte superior calculado e mantém as letras no topo", () => {
    expect(motionSource).toContain("LYRICS_FOCUS_RATIO = 0.08");
    expect(cascadeSource).toContain("return 0;");
  });

  it("não faz fade ao abrir letras e espera três segundos após o gesto", () => {
    expect(lyricsSource).toContain("new Animated.Value(1)");
    expect(lyricsSource).not.toContain("duration: 2000");
    expect(lyricsSource).toContain("}, 3000);");
    expect(lyricsSource).toContain("duration: 700");
  });
});
