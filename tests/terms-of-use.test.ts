import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const termsData = readFileSync("lib/terms-of-use.ts", "utf8");
const settingsSource = readFileSync("components/player-settings.tsx", "utf8");
const playerSource = readFileSync("app/(tabs)/index.tsx", "utf8");

describe("offline terms of use", () => {
  it("embeds all 38 user-provided sections in the app source", () => {
    expect(termsData).toContain("TERMOS DE USO — SIX PLAYER");
    expect((termsData.match(/\d+\. /g) ?? []).length).toBeGreaterThanOrEqual(38);
    expect(termsData).toContain("29. PRIVACIDADE E PROTEÇÃO DE DADOS");
    expect(termsData).toContain("38. DISPOSIÇÕES FINAIS");
    expect(termsData).toContain("https://github.com/sixccu/Six-Player");
  });

  it("adds a legal entry to the existing scrollable settings panel", () => {
    expect(settingsSource).toContain('accessibilityLabel="Ler Termos de Uso"');
    expect(settingsSource).toContain("<ScrollView contentContainerStyle={styles.panelContent}");
    expect(settingsSource).toContain("maxHeight: Math.max(96, height - 110)");
    expect(playerSource).toContain("onOpenTerms={() => { setSettingsOpen(false); setTermsOfUseOpen(true); }}");
  });

  it("opens a centered fade modal with local scrollable text and tap-outside dismissal", () => {
    expect(settingsSource).toContain('<Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>');
    expect(settingsSource).toContain("styles.termsOverlay");
    expect(settingsSource).toContain('accessibilityLabel="Fechar Termos de Uso"');
    expect(settingsSource).toContain("<ScrollView style={styles.termsScroll}");
    expect(settingsSource).toContain("TERMS_OF_USE_LINES.map");
    expect(settingsSource).toContain('onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar Termos de Uso"');
    expect(playerSource).toContain("<TermsOfUseModal visible={termsOfUseOpen}");
  });
});
