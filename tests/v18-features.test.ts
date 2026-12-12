import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");

describe("v18: controles do cabeçalho sobre letras", () => {
  it("não deixa o gesto vertical capturar os botões do cabeçalho", () => {
    expect(playerSource).toContain("const isPlayerHeaderTouch = (pageY: number)");
    expect(playerSource).toContain("!isPlayerHeaderTouch(event.nativeEvent.pageY)");
    expect(playerSource).toContain("!isPlayerHeaderTouch(touchStartYRef.current)");
  });
});
