import assert from "node:assert/strict";
import { shouldUseNativeBlur } from "./glass-policy.ts";

// iOS e Android >= 31 usam BlurView nativo quando movimento não está reduzido
assert.equal(
  shouldUseNativeBlur({ platformOs: "ios", reducedMotion: false }),
  true,
);
assert.equal(
  shouldUseNativeBlur({ platformOs: "android", androidApiLevel: 34, reducedMotion: false }),
  true,
);
assert.equal(
  shouldUseNativeBlur({ platformOs: "android", androidApiLevel: 31, reducedMotion: false }),
  true,
);

// Android modesto (< API 31) cai automaticamente para fallback sólido sem blur
assert.equal(
  shouldUseNativeBlur({ platformOs: "android", androidApiLevel: 30, reducedMotion: false }),
  false,
);
assert.equal(
  shouldUseNativeBlur({ platformOs: "android", androidApiLevel: 26, reducedMotion: false }),
  false,
);

// "Reduzir movimento" e flag disableBlur forçam fallback em qualquer plataforma
assert.equal(
  shouldUseNativeBlur({ platformOs: "ios", reducedMotion: true }),
  false,
);
assert.equal(
  shouldUseNativeBlur({ platformOs: "android", androidApiLevel: 34, reducedMotion: false, disableBlur: true }),
  false,
);

console.log("All glass blur fallback policy tests passed.");
