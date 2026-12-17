import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const termsData = readFileSync("lib/terms-of-use.ts", "utf8");
const privacyData = readFileSync("lib/privacy-policy.ts", "utf8");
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

  it("embeds the user-provided privacy policy for offline access", () => {
    expect(privacyData).toContain("PRIVACY_POLICY_LINES");
    expect(privacyData.length).toBeGreaterThan(1000);
  });

  it("adds legal entries to the existing scrollable settings panel", () => {
    expect(settingsSource).toContain('accessibilityLabel="Ler Termos de Uso"');
    expect(settingsSource).toContain("<ScrollView contentContainerStyle={styles.panelContent}");
    expect(settingsSource).toContain("maxHeight: Math.max(96, height - 110)");
    expect(settingsSource).toContain('accessibilityLabel="Ler Política de Privacidade"');
    expect(playerSource).toContain('setLegalDocumentOpen("terms")');
    expect(playerSource).toContain('setLegalDocumentOpen("privacy")');
  });

  it("opens a centered fade modal with local scrollable text and tap-outside dismissal", () => {
    expect(settingsSource).toContain('<Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>');
    expect(settingsSource).toContain("styles.termsOverlay");
    expect(settingsSource).toContain("<ScrollView style={styles.termsScroll}");
    expect(settingsSource).toContain("<View\n          style={[styles.termsCard");
    expect(settingsSource).toContain("termsScroll: { flex: 1, minHeight: 0, marginTop: 10 }");
    expect(settingsSource).not.toContain("onPress={(event) => event.stopPropagation()}");
    expect(settingsSource).toContain("lines.map((line, index)");
    expect(settingsSource).toContain("onPress={onClose}");
    expect(settingsSource).toContain("termsLink: { color: \"#1267B1\"");
    expect(settingsSource).toContain("Linking.openURL(url)");
    expect(settingsSource).not.toContain("termsCloseButton");
    expect(playerSource).toContain("<LegalDocumentModal visible={legalDocumentOpen !== null}");
  });
});
