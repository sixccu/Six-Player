import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const playerSource = readFileSync(join(process.cwd(), "app", "(tabs)", "index.tsx"), "utf8");

describe("play mode controls", () => {
  it("disables repeat when shuffle is enabled", () => {
    expect(playerSource).toContain("if (nextEnabled) {\n      setPlayMode(\"off\");");
  });

  it("disables shuffle when a repeat mode is enabled", () => {
    expect(playerSource).toContain("if (nextMode !== \"off\") setShuffleEnabled(false);");
  });

  it("uses rounded styling for active mode buttons", () => {
    expect(playerSource).toContain("modeButtonActive: { borderRadius: 22");
  });
});
