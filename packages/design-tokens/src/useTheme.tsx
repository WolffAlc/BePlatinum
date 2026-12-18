import React, { createContext, useContext, useMemo, useState } from "react";
import { darkTheme, lightTheme, type Theme } from "./tokens";

interface ThemeContextValue {
  readonly theme: Theme;
  readonly mode: Theme["mode"];
  readonly setMode: (mode: Theme["mode"]) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export interface ThemeProviderProps {
  readonly children: React.ReactNode;
  readonly initialMode?: Theme["mode"];
}

export function ThemeProvider({
  children,
  initialMode = "dark",
}: ThemeProviderProps): React.JSX.Element {
  const [mode, setMode] = useState<Theme["mode"]>(initialMode);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: mode === "dark" ? darkTheme : lightTheme,
      mode,
      setMode,
    }),
    [mode],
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
    setMode: () => {},
  };
}
