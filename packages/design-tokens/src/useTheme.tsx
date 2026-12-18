import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { darkTheme, lightTheme, type Theme, type ThemePreference } from "./tokens";

interface ThemeContextValue {
  readonly theme: Theme;
  readonly mode: Theme["mode"];
  readonly preference: ThemePreference;
  readonly setMode: (mode: Theme["mode"]) => void;
  readonly setPreference: (pref: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  readonly children: React.ReactNode;
  readonly initialMode?: Theme["mode"];
  readonly initialPreference?: ThemePreference;
  readonly systemColorScheme?: "dark" | "light" | null;
  readonly onPreferenceChange?: (pref: ThemePreference) => void;
}

export function ThemeProvider({
  children,
  initialMode = "dark",
  initialPreference,
  systemColorScheme,
  onPreferenceChange,
}: ThemeProviderProps): React.JSX.Element {
  const [preference, setPreferenceState] = useState<ThemePreference>(
    initialPreference ?? initialMode,
  );

  const setPreference = useCallback(
    (next: ThemePreference) => {
      setPreferenceState(next);
      onPreferenceChange?.(next);
    },
    [onPreferenceChange],
  );

  const setMode = useCallback(
    (nextMode: Theme["mode"]) => {
      setPreference(nextMode);
    },
    [setPreference],
  );

  const resolvedMode: Theme["mode"] =
    preference === "system"
      ? systemColorScheme === "light"
        ? "light"
        : "dark"
      : preference;

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: resolvedMode === "dark" ? darkTheme : lightTheme,
      mode: resolvedMode,
      preference,
      setMode,
      setPreference,
    }),
    [preference, resolvedMode, setMode, setPreference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Hook React Native para consumo dos tokens tipados do BePlatinum.
 * Retorna darkTheme por padrão mesmo fora de um ThemeProvider explícito.
 */
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (ctx) return ctx;
  return {
    theme: darkTheme,
    mode: "dark",
    preference: "dark",
    setMode: () => {},
    setPreference: () => {},
  };
}
