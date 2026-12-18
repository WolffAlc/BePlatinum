import React from "react";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Polygon,
  Rect,
  Stop,
} from "react-native-svg";
import { useTheme, type RarityTier } from "@beplatinum/design-tokens";

export type EmptyIllustrationVariant = "empty" | "search" | "private";
export type ErrorIllustrationVariant = "error" | "offline" | "private";

/**
 * Emblema autoral BePlatinum em SVG (prisma hexagonal e núcleo luminoso, sem marcas Sony/PlayStation).
 */
export function BrandCrestSvg({ size = 48 }: { readonly size?: number }): React.JSX.Element {
  const { theme } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityElementsHidden>
      <Defs>
        <LinearGradient id="bp-crest-grad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0%" stopColor={theme.colors.brand.accent} stopOpacity={1} />
          <Stop offset="55%" stopColor={theme.colors.brand.primary} stopOpacity={1} />
          <Stop offset="100%" stopColor={theme.colors.trophy.platinum} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Polygon
        points="32,4 56,16 56,42 32,60 8,42 8,16"
        fill={theme.colors.surface.level2}
        stroke="url(#bp-crest-grad)"
        strokeWidth={2.5}
      />
      <Polygon
        points="32,12 46,21 41,40 32,47 23,40 18,21"
        fill="url(#bp-crest-grad)"
        opacity={0.92}
      />
      <Polygon points="32,18 39,26 32,37 25,26" fill="#FFFFFF" opacity={0.85} />
    </Svg>
  );
}

/**
 * Selo vetorial autoral para cada faixa de raridade.
 */
export function RaritySealSvg({
  tier,
  size = 12,
}: {
  readonly tier: RarityTier;
  readonly size?: number;
}): React.JSX.Element {
  const { theme } = useTheme();
  const color = theme.colors.rarity[tier];

  if (tier === "ultraRare") {
    return (
      <Svg width={size} height={size} viewBox="0 0 16 16" accessibilityElementsHidden>
        <Polygon points="8,1 10.2,5.6 15,8 10.2,10.4 8,15 5.8,10.4 1,8 5.8,5.6" fill={color} />
      </Svg>
    );
  }

  if (tier === "veryRare") {
    return (
      <Svg width={size} height={size} viewBox="0 0 16 16" accessibilityElementsHidden>
        <Polygon points="8,1.5 14,8 8,14.5 2,8" fill={color} />
        <Polygon points="8,4.5 11,8 8,11.5 5,8" fill="#0B0F1A" />
      </Svg>
    );
  }

  if (tier === "rare") {
    return (
      <Svg width={size} height={size} viewBox="0 0 16 16" accessibilityElementsHidden>
        <Polygon points="8,2 13.5,5.5 11.5,13 4.5,13 2.5,5.5" fill={color} />
      </Svg>
    );
  }

  if (tier === "uncommon") {
    return (
      <Svg width={size} height={size} viewBox="0 0 16 16" accessibilityElementsHidden>
        <Polygon points="8,2.5 13,8 8,13.5 3,8" fill={color} />
      </Svg>
    );
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" accessibilityElementsHidden>
      <Circle cx="8" cy="8" r="4.5" fill={color} />
    </Svg>
  );
}

/**
 * Ilustrações SVG autorais para estados vazios (sem jogos, busca, perfil privado).
 */
export function EmptyStateIllustration({
  variant = "empty",
  size = 84,
}: {
  readonly variant?: EmptyIllustrationVariant;
  readonly size?: number;
}): React.JSX.Element {
  const { theme } = useTheme();
  const primary = theme.colors.brand.primary;
  const accent = theme.colors.brand.accent;
  const muted = theme.colors.text.muted;

  if (variant === "private") {
    return (
      <Svg width={size} height={size} viewBox="0 0 84 84" accessibilityElementsHidden>
        <Polygon
          points="42,8 68,20 65,48 42,74 19,48 16,20"
          fill={theme.colors.surface.level2}
          stroke={theme.colors.semantic.warning}
          strokeWidth={2}
        />
        <Rect
          x="30"
          y="39"
          width="24"
          height="18"
          rx="4"
          fill={theme.colors.surface.level3}
          stroke={theme.colors.semantic.warningText}
          strokeWidth={2}
        />
        <Path
          d="M35 39 V32 C35 28 38 25 42 25 C46 25 49 28 49 32 V39"
          fill="none"
          stroke={theme.colors.semantic.warningText}
          strokeWidth={2.2}
        />
        <Circle cx="42" cy="48" r="2.5" fill={theme.colors.semantic.warningText} />
      </Svg>
    );
  }

  if (variant === "search") {
    return (
      <Svg width={size} height={size} viewBox="0 0 84 84" accessibilityElementsHidden>
        <Circle
          cx="38"
          cy="38"
          r="22"
          fill={theme.colors.surface.level2}
          stroke={accent}
          strokeWidth={2.2}
        />
        <Polygon points="38,24 46,32 42,46 34,46 30,32" fill={primary} opacity={0.75} />
        <Line
          x1="54"
          y1="54"
          x2="70"
          y2="70"
          stroke={accent}
          strokeWidth={4}
          strokeLinecap="round"
        />
      </Svg>
    );
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 84 84" accessibilityElementsHidden>
      <Polygon
        points="42,10 66,24 66,54 42,72 18,54 18,24"
        fill={theme.colors.surface.level2}
        stroke={primary}
        strokeWidth={2}
      />
      <Polygon points="42,22 54,32 49,50 35,50 30,32" fill={theme.colors.surface.level3} stroke={muted} strokeWidth={1.5} />
      <Line x1="34" y1="58" x2="50" y2="58" stroke={accent} strokeWidth={2.5} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * Ilustrações SVG autorais para estados de erro e offline.
 */
export function ErrorStateIllustration({
  variant = "error",
  size = 84,
}: {
  readonly variant?: ErrorIllustrationVariant;
  readonly size?: number;
}): React.JSX.Element {
  const { theme } = useTheme();

  if (variant === "private") {
    return <EmptyStateIllustration variant="private" size={size} />;
  }

  if (variant === "offline") {
    return (
      <Svg width={size} height={size} viewBox="0 0 84 84" accessibilityElementsHidden>
        <Polygon
          points="42,10 68,24 68,54 42,72 16,54 16,24"
          fill={theme.colors.surface.level2}
          stroke={theme.colors.semantic.warning}
          strokeWidth={2}
        />
        <Path
          d="M28 40 C36 33 48 33 56 40"
          fill="none"
          stroke={theme.colors.semantic.warningText}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
        <Path
          d="M34 48 C39 44 45 44 50 48"
          fill="none"
          stroke={theme.colors.semantic.warningText}
          strokeWidth={2.5}
          strokeLinecap="round"
        />
        <Line
          x1="25"
          y1="58"
          x2="59"
          y2="26"
          stroke={theme.colors.semantic.errorText}
          strokeWidth={2.8}
          strokeLinecap="round"
        />
      </Svg>
    );
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 84 84" accessibilityElementsHidden>
      <Polygon
        points="42,12 72,66 12,66"
        fill={theme.colors.semantic.errorSoft}
        stroke={theme.colors.semantic.error}
        strokeWidth={2.2}
      />
      <Line
        x1="42"
        y1="30"
        x2="42"
        y2="48"
        stroke={theme.colors.semantic.errorText}
        strokeWidth={3.5}
        strokeLinecap="round"
      />
      <Circle cx="42" cy="57" r="2.5" fill={theme.colors.semantic.errorText} />
    </Svg>
  );
}
