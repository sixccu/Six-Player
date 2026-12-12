import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");

describe("v20: capas lazy e controle de memória", () => {
  it("carrega itens visíveis e alguns próximos, com deduplicação", () => {
    expect(playerSource).toContain("function LazyCoverImage");
    expect(playerSource).toContain("for (let offset = 0; offset <= 3; offset += 1)");
    expect(playerSource).toContain("for (const track of tracksToPrefetch) await requestCoverUri(track.uri)");
    expect(playerSource).toContain("while (coverUriCache.size > COVER_URI_CACHE_LIMIT)");
    expect(playerSource).not.toContain("setTimeout(resolve, 180)");
  });
});
