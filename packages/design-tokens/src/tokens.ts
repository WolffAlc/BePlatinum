export type TrophyType = "platinum" | "gold" | "silver" | "bronze";

export type RarityTier = "common" | "uncommon" | "rare" | "veryRare" | "ultraRare";

export interface TypographyStyleToken {
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly letterSpacing: number;
}

export interface ShadowToken {
  readonly shadowColor: string;
  readonly shadowOffset: { readonly width: number; readonly height: number };
  readonly shadowOpacity: number;
  readonly shadowRadius: number;
  readonly elevation: number;
}

export interface ThemeColors {
  readonly background: {
    readonly primary: string;
    readonly scrim: string;
  };
  readonly surface: {
    readonly level1: string;
    readonly level2: string;
    readonly level3: string;
  };
  readonly border: {
    readonly subtle: string;
    readonly luminous: string;
    readonly focus: string;
  };
  readonly text: {
    readonly primary: string;
    readonly secondary: string;
    readonly muted: string;
    readonly onPrimary: string;
    readonly onAccent: string;
  };
  readonly brand: {
    readonly primary: string;
    readonly primaryPressed: string;
    readonly primarySoft: string;
    readonly accent: string;
    readonly accentSoft: string;
  };
  readonly trophy: Record<TrophyType, string>;
  readonly semantic: {
    readonly success: string;
    readonly successText: string;
    readonly successSoft: string;
    readonly warning: string;
    readonly warningText: string;
    readonly warningSoft: string;
    readonly error: string;
    readonly errorText: string;
    readonly errorSoft: string;
    readonly info: string;
    readonly infoText: string;
    readonly infoSoft: string;
  };
  readonly rarity: Record<RarityTier, string>;
}

export interface Theme {
  readonly mode: "dark" | "light";
  readonly colors: ThemeColors;
  readonly typography: {
    readonly fontFamily: {
      readonly display: string;
      readonly displaySemiBold: string;
      readonly body: string;
      readonly bodyMedium: string;
      readonly bodySemiBold: string;
      readonly bodyBold: string;
    };
    readonly scale: {
      readonly display: TypographyStyleToken;
      readonly h1: TypographyStyleToken;
      readonly h2: TypographyStyleToken;
      readonly h3: TypographyStyleToken;
      readonly body: TypographyStyleToken;
      readonly caption: TypographyStyleToken;
      readonly label: TypographyStyleToken;
    };
  };
  readonly spacing: {
    readonly 0: 0;
    readonly 1: 4;
    readonly 2: 8;
    readonly 3: 12;
    readonly 4: 16;
    readonly 5: 20;
    readonly 6: 24;
    readonly 8: 32;
    readonly 10: 40;
    readonly 12: 48;
    readonly 16: 64;
  };
  readonly radius: {
    readonly none: 0;
    readonly xs: 4;
    readonly sm: 8;
    readonly md: 12;
    readonly lg: 16;
    readonly xl: 24;
    readonly full: 9999;
  };
  readonly shadows: {
    readonly card: ShadowToken;
    readonly glowPrimary: ShadowToken;
    readonly glowCyan: ShadowToken;
    readonly glowPlatinum: ShadowToken;
  };
  readonly animation: {
    readonly duration: {
      readonly fast: number;
      readonly normal: number;
      readonly slow: number;
      readonly celebration: number;
    };
    readonly easing: {
      readonly standard: readonly [number, number, number, number];
      readonly decelerate: readonly [number, number, number, number];
      readonly accelerate: readonly [number, number, number, number];
    };
  };
  readonly zIndex: {
    readonly base: number;
    readonly card: number;
    readonly sticky: number;
    readonly header: number;
    readonly tabBar: number;
    readonly overlay: number;
    readonly modal: number;
    readonly toast: number;
  };
}

const sharedTypography: Theme["typography"] = {
  fontFamily: {
    display: "Rajdhani_700Bold",
    displaySemiBold: "Rajdhani_600SemiBold",
    body: "Inter_400Regular",
    bodyMedium: "Inter_500Medium",
    bodySemiBold: "Inter_600SemiBold",
    bodyBold: "Inter_700Bold",
  },
  scale: {
    display: {
      fontFamily: "Rajdhani_700Bold",
      fontSize: 32,
      lineHeight: 38,
      letterSpacing: 0.6,
    },
    h1: {
      fontFamily: "Rajdhani_700Bold",
      fontSize: 26,
      lineHeight: 32,
      letterSpacing: 0.4,
    },
    h2: {
      fontFamily: "Rajdhani_700Bold",
      fontSize: 21,
      lineHeight: 26,
      letterSpacing: 0.3,
    },
    h3: {
      fontFamily: "Rajdhani_600SemiBold",
      fontSize: 18,
      lineHeight: 24,
      letterSpacing: 0.2,
    },
    body: {
      fontFamily: "Inter_400Regular",
      fontSize: 15,
      lineHeight: 22,
      letterSpacing: 0,
    },
    caption: {
      fontFamily: "Inter_400Regular",
      fontSize: 13,
      lineHeight: 18,
      letterSpacing: 0.1,
    },
    label: {
      fontFamily: "Inter_600SemiBold",
      fontSize: 12,
      lineHeight: 16,
      letterSpacing: 0.4,
    },
  },
};

const sharedSpacing: Theme["spacing"] = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
};

const sharedRadius: Theme["radius"] = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
};

const sharedAnimation: Theme["animation"] = {
  duration: {
    fast: 140,
    normal: 240,
    slow: 420,
    celebration: 1100,
  },
  easing: {
    standard: [0.2, 0.0, 0.0, 1.0],
    decelerate: [0.0, 0.0, 0.2, 1.0],
    accelerate: [0.4, 0.0, 1.0, 1.0],
  },
};

const sharedZIndex: Theme["zIndex"] = {
  base: 0,
  card: 10,
  sticky: 20,
  header: 30,
  tabBar: 40,
  overlay: 50,
  modal: 60,
  toast: 70,
};

export const darkTheme: Theme = {
  mode: "dark",
  colors: {
    background: {
      primary: "#0B0F1A",
      scrim: "rgba(6, 9, 16, 0.82)",
    },
    surface: {
      level1: "#11182A",
      level2: "#17213B",
      level3: "#1F2D4F",
    },
    border: {
      subtle: "#27375E",
      luminous: "#3B5998",
      focus: "#00E5FF",
    },
    text: {
      primary: "#F3F6FC",
      secondary: "#B3C1DE",
      muted: "#8E9EC2",
      onPrimary: "#FFFFFF",
      onAccent: "#06101D",
    },
    brand: {
      primary: "#2E6BFF",
      primaryPressed: "#1F54D9",
      primarySoft: "rgba(46, 107, 255, 0.16)",
      accent: "#00E5FF",
      accentSoft: "rgba(0, 229, 255, 0.14)",
    },
    trophy: {
      platinum: "#A8C7E6",
      gold: "#FFC83D",
      silver: "#C0C7D1",
      bronze: "#CD7F32",
    },
    semantic: {
      success: "#22C55E",
      successText: "#4ADE80",
      successSoft: "rgba(34, 197, 94, 0.16)",
      warning: "#F59E0B",
      warningText: "#FBBF24",
      warningSoft: "rgba(245, 158, 11, 0.16)",
      error: "#EF4444",
      errorText: "#FCA5A5",
      errorSoft: "rgba(239, 68, 68, 0.16)",
      info: "#38BDF8",
      infoText: "#7DD3FC",
      infoSoft: "rgba(56, 189, 248, 0.16)",
    },
    rarity: {
      common: "#94A3B8",
      uncommon: "#4ADE80",
      rare: "#38BDF8",
      veryRare: "#A855F7",
      ultraRare: "#00E5FF",
    },
  },
  typography: sharedTypography,
  spacing: sharedSpacing,
  radius: sharedRadius,
  shadows: {
    card: {
      shadowColor: "#02040A",
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.45,
      shadowRadius: 16,
      elevation: 6,
    },
    glowPrimary: {
      shadowColor: "#2E6BFF",
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.42,
      shadowRadius: 14,
      elevation: 8,
    },
    glowCyan: {
      shadowColor: "#00E5FF",
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.5,
      shadowRadius: 16,
      elevation: 10,
    },
    glowPlatinum: {
      shadowColor: "#A8C7E6",
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.65,
      shadowRadius: 20,
      elevation: 12,
    },
  },
  animation: sharedAnimation,
  zIndex: sharedZIndex,
};

/**
 * Estrutura preparada para futura ativação de tema claro em fases posteriores.
 * O BePlatinum é dark mode first na Fase 1.
 */
export const lightTheme: Theme = {
  mode: "light",
  colors: {
    background: {
      primary: "#F4F7FC",
      scrim: "rgba(11, 15, 26, 0.55)",
    },
    surface: {
      level1: "#FFFFFF",
      level2: "#EAF0FA",
      level3: "#DCE5F5",
    },
    border: {
      subtle: "#CBD6EC",
      luminous: "#6F94E8",
      focus: "#007EA7",
    },
    text: {
      primary: "#0B0F1A",
      secondary: "#33415C",
      muted: "#526280",
      onPrimary: "#FFFFFF",
      onAccent: "#06101D",
    },
    brand: {
      primary: "#2258E6",
      primaryPressed: "#1943B8",
      primarySoft: "rgba(34, 88, 230, 0.12)",
      accent: "#009BB5",
      accentSoft: "rgba(0, 155, 181, 0.12)",
    },
    trophy: {
      platinum: "#5C89B5",
      gold: "#C78E00",
      silver: "#6B7685",
      bronze: "#9E5B1C",
    },
    semantic: {
      success: "#16A34A",
      successText: "#15803D",
      successSoft: "rgba(22, 163, 74, 0.12)",
      warning: "#D97706",
      warningText: "#B45309",
      warningSoft: "rgba(217, 119, 6, 0.12)",
      error: "#DC2626",
      errorText: "#B91C1C",
      errorSoft: "rgba(220, 38, 38, 0.12)",
      info: "#0284C7",
      infoText: "#0369A1",
      infoSoft: "rgba(2, 132, 199, 0.12)",
    },
    rarity: {
      common: "#64748B",
      uncommon: "#15803D",
      rare: "#0369A1",
      veryRare: "#7E22CE",
      ultraRare: "#007EA7",
    },
  },
  typography: sharedTypography,
  spacing: sharedSpacing,
  radius: sharedRadius,
  shadows: {
    card: {
      shadowColor: "#0B0F1A",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.08,
      shadowRadius: 12,
      elevation: 3,
    },
    glowPrimary: {
      shadowColor: "#2258E6",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.2,
      shadowRadius: 10,
      elevation: 4,
    },
    glowCyan: {
      shadowColor: "#009BB5",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.22,
      shadowRadius: 12,
      elevation: 5,
    },
    glowPlatinum: {
      shadowColor: "#5C89B5",
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.25,
      shadowRadius: 14,
      elevation: 6,
    },
  },
  animation: sharedAnimation,
  zIndex: sharedZIndex,
};
