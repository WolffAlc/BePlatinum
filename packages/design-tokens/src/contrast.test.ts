import assert from "node:assert/strict";
import { darkTheme } from "./tokens.ts";
import { contrastRatio } from "./contrast.ts";

const surfaces = [
  { name: "bg.primary", hex: darkTheme.colors.background.primary },
  { name: "surface.level1", hex: darkTheme.colors.surface.level1 },
  { name: "surface.level2", hex: darkTheme.colors.surface.level2 },
  { name: "surface.level3", hex: darkTheme.colors.surface.level3 },
] as const;

const textChecks = [
  { name: "text.primary", hex: darkTheme.colors.text.primary, minRatio: 4.5 },
  { name: "text.secondary", hex: darkTheme.colors.text.secondary, minRatio: 4.5 },
  { name: "text.muted", hex: darkTheme.colors.text.muted, minRatio: 4.5 },
  { name: "brand.accent", hex: darkTheme.colors.brand.accent, minRatio: 4.5 },
  { name: "trophy.platinum", hex: darkTheme.colors.trophy.platinum, minRatio: 4.5 },
  { name: "trophy.gold", hex: darkTheme.colors.trophy.gold, minRatio: 4.5 },
  { name: "trophy.silver", hex: darkTheme.colors.trophy.silver, minRatio: 4.5 },
  { name: "trophy.bronze", hex: darkTheme.colors.trophy.bronze, minRatio: 3.0 },
  { name: "semantic.successText", hex: darkTheme.colors.semantic.successText, minRatio: 4.5 },
  { name: "semantic.warningText", hex: darkTheme.colors.semantic.warningText, minRatio: 4.5 },
  { name: "semantic.errorText", hex: darkTheme.colors.semantic.errorText, minRatio: 4.5 },
  { name: "semantic.infoText", hex: darkTheme.colors.semantic.infoText, minRatio: 4.5 },
] as const;

for (const surface of surfaces) {
  for (const fg of textChecks) {
    const ratio = contrastRatio(fg.hex, surface.hex);
    console.log(
      `${fg.name} (${fg.hex}) on ${surface.name} (${surface.hex}) => ${ratio.toFixed(2)}:1 (min ${fg.minRatio}:1)`,
    );
    assert.ok(
      ratio >= fg.minRatio,
      `Contrast failure: ${fg.name} on ${surface.name} = ${ratio.toFixed(2)}:1 < ${fg.minRatio}:1`,
    );
  }
}

const primaryBtnRatio = contrastRatio(
  darkTheme.colors.text.onPrimary,
  darkTheme.colors.brand.primary,
);
console.log(
  `text.onPrimary (${darkTheme.colors.text.onPrimary}) on brand.primary (${darkTheme.colors.brand.primary}) => ${primaryBtnRatio.toFixed(2)}:1`,
);
assert.ok(
  primaryBtnRatio >= 4.5,
  `Primary button contrast = ${primaryBtnRatio.toFixed(2)}:1 < 4.5:1`,
);

const accentBtnRatio = contrastRatio(darkTheme.colors.text.onAccent, darkTheme.colors.brand.accent);
console.log(
  `text.onAccent (${darkTheme.colors.text.onAccent}) on brand.accent (${darkTheme.colors.brand.accent}) => ${accentBtnRatio.toFixed(2)}:1`,
);
assert.ok(accentBtnRatio >= 4.5, `Accent badge contrast = ${accentBtnRatio.toFixed(2)}:1 < 4.5:1`);

console.log("All WCAG AA contrast checks passed.");
