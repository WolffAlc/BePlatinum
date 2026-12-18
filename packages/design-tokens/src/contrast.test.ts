import assert from "node:assert/strict";
import { darkTheme, lightTheme, type Theme } from "./tokens.ts";
import { contrastRatio } from "./contrast.ts";

function assertThemeContrast(label: string, theme: Theme): void {
  const surfaces = [
    { name: "bg.primary", hex: theme.colors.background.primary },
    { name: "surface.level1", hex: theme.colors.surface.level1 },
    { name: "surface.level2", hex: theme.colors.surface.level2 },
    { name: "surface.level3", hex: theme.colors.surface.level3 },
  ] as const;

  const textChecks = [
    { name: "text.primary", hex: theme.colors.text.primary, minRatio: 4.5 },
    { name: "text.secondary", hex: theme.colors.text.secondary, minRatio: 4.5 },
    { name: "text.muted", hex: theme.colors.text.muted, minRatio: 4.5 },
    { name: "brand.accent", hex: theme.colors.brand.accent, minRatio: 4.5 },
    { name: "trophyText.platinum", hex: theme.colors.trophyText.platinum, minRatio: 4.5 },
    { name: "trophyText.gold", hex: theme.colors.trophyText.gold, minRatio: 4.5 },
    { name: "trophyText.silver", hex: theme.colors.trophyText.silver, minRatio: 4.5 },
    { name: "trophyText.bronze", hex: theme.colors.trophyText.bronze, minRatio: 3.0 },
    { name: "semantic.successText", hex: theme.colors.semantic.successText, minRatio: 4.5 },
    { name: "semantic.warningText", hex: theme.colors.semantic.warningText, minRatio: 4.5 },
    { name: "semantic.errorText", hex: theme.colors.semantic.errorText, minRatio: 4.5 },
    { name: "semantic.infoText", hex: theme.colors.semantic.infoText, minRatio: 4.5 },
  ] as const;

  for (const surface of surfaces) {
    for (const fg of textChecks) {
      const ratio = contrastRatio(fg.hex, surface.hex);
      assert.ok(
        ratio >= fg.minRatio,
        `[${label}] Contrast failure: ${fg.name} (${fg.hex}) on ${surface.name} (${surface.hex}) = ${ratio.toFixed(2)}:1 < ${fg.minRatio}:1`,
      );
    }
  }

  // Metais dos troféus sobre cápsula própria (trophyChipBg)
  for (const [metal, hex] of Object.entries(theme.colors.trophy)) {
    const ratio = contrastRatio(hex, theme.colors.trophyChipBg);
    assert.ok(
      ratio >= 4.5,
      `[${label}] Trophy metal ${metal} (${hex}) on trophyChipBg (${theme.colors.trophyChipBg}) = ${ratio.toFixed(2)}:1 < 4.5:1`,
    );
  }

  const primaryBtnRatio = contrastRatio(theme.colors.text.onPrimary, theme.colors.brand.primary);
  assert.ok(
    primaryBtnRatio >= 4.5,
    `[${label}] Primary button contrast = ${primaryBtnRatio.toFixed(2)}:1 < 4.5:1`,
  );

  const secondaryBtnRatio = contrastRatio(
    theme.colors.text.onPrimary,
    theme.colors.brand.secondary,
  );
  assert.ok(
    secondaryBtnRatio >= 4.5,
    `[${label}] Secondary gradient contrast = ${secondaryBtnRatio.toFixed(2)}:1 < 4.5:1`,
  );

  const accentBtnRatio = contrastRatio(theme.colors.text.onAccent, theme.colors.brand.accent);
  assert.ok(
    accentBtnRatio >= 4.5,
    `[${label}] Accent badge contrast = ${accentBtnRatio.toFixed(2)}:1 < 4.5:1`,
  );

  console.log(
    `[${label}] WCAG AA passed (text/bg=${contrastRatio(theme.colors.text.primary, theme.colors.background.primary).toFixed(2)}:1, primary=${primaryBtnRatio.toFixed(2)}:1, violet=${secondaryBtnRatio.toFixed(2)}:1)`,
  );
}

assertThemeContrast("darkTheme", darkTheme);
assertThemeContrast("lightTheme", lightTheme);
console.log("All WCAG AA contrast checks passed for Dark & Light themes.");
