import { describe, expect, it } from "vitest";
import { maskProfanity } from "../lib/lyrics-profanity";

describe("máscara de palavrões nas letras", () => {
  it("troca palavrões por asteriscos mantendo a primeira letra e o tamanho", () => {
    expect(maskProfanity("Porra, que caralho!")).toBe("P****, que c******!");
    expect(maskProfanity("essa merda de vida")).toBe("essa m**** de vida");
  });

  it("não altera o comprimento da linha (karaokê continua sincronizado)", () => {
    const line = "Vai tomar no cu, seu desgraçado";
    expect(maskProfanity(line)).toHaveLength(line.length);
    expect(maskProfanity(line)).toBe("Vai tomar no **, seu d*********");
  });

  it("ignora palavras comuns que contêm as mesmas sílabas", () => {
    expect(maskProfanity("O computador e a disputa")).toBe("O computador e a disputa");
    expect(maskProfanity("Amor de verdade")).toBe("Amor de verdade");
    expect(maskProfanity("")).toBe("");
  });
});
