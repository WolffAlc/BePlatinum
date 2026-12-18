export interface BlurCapabilityInput {
  readonly platformOs: string;
  readonly androidApiLevel?: number;
  readonly reducedMotion: boolean;
  readonly disableBlur?: boolean;
}

/**
 * Decide se BlurView nativo deve ser usado ou se deve cair para superfície sólida translúcida.
 * Em Android < API 31 (sem RenderEffect nativo fluido) ou com "Reduzir movimento" ativo, usa fallback.
 */
export function shouldUseNativeBlur({
  platformOs,
  androidApiLevel = 31,
  reducedMotion,
  disableBlur = false,
}: BlurCapabilityInput): boolean {
  if (disableBlur || reducedMotion) {
    return false;
  }
  if (platformOs === "android") {
    return androidApiLevel >= 31;
  }
  return platformOs === "ios" || platformOs === "web";
}
