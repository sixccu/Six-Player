import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");
const nativeSource = readFileSync("modules/six-media3/android/src/main/java/expo/modules/sixmedia3/SixMedia3Module.kt", "utf8");

describe("v15: playlist limpa e fluidez durante reprodução", () => {
  it("não desenha recorte nem controles sobre a playlist", () => {
    expect(playerSource).not.toContain("playlistControlsBackdrop");
    expect(playerSource).toContain("!activeListMode && <Animated.View");
    expect(playerSource).toContain("paddingBottom: 24");
  });

  it("mantém o relógio nativo em uma cadência que não congestiona a UI", () => {
    expect(nativeSource).toContain("const val PROGRESS_INTERVAL_MS = 100L");
  });
});
