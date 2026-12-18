import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import type { ThemePreference } from "@beplatinum/design-tokens";

const THEME_PREF_KEY = "beplatinum.theme.preference";

function isValidThemePreference(raw: string | null): raw is ThemePreference {
  return raw === "dark" || raw === "light" || raw === "system";
}

export async function loadThemePreference(): Promise<ThemePreference> {
  try {
    if (Platform.OS === "web") {
      if (typeof globalThis.localStorage !== "undefined") {
        const val = globalThis.localStorage.getItem(THEME_PREF_KEY);
        return isValidThemePreference(val) ? val : "dark";
      }
      return "dark";
    }
    const stored = await SecureStore.getItemAsync(THEME_PREF_KEY);
    return isValidThemePreference(stored) ? stored : "dark";
  } catch {
    return "dark";
  }
}

export async function saveThemePreference(pref: ThemePreference): Promise<void> {
  try {
    if (Platform.OS === "web") {
      if (typeof globalThis.localStorage !== "undefined") {
        globalThis.localStorage.setItem(THEME_PREF_KEY, pref);
      }
      return;
    }
    await SecureStore.setItemAsync(THEME_PREF_KEY, pref);
  } catch {
    // Fallback silencioso caso armazenamento local falhe
  }
}
