import React, { useEffect, useState } from "react";
import { StyleSheet, View, useColorScheme } from "react-native";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useReducedMotion } from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Rajdhani_600SemiBold, Rajdhani_700Bold } from "@expo-google-fonts/rajdhani";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";
import { ThemeProvider, useTheme, type ThemePreference } from "@beplatinum/design-tokens";
import { DataSourceProvider } from "@/core/api/psn-queries";
import { loadThemePreference, saveThemePreference } from "@/core/storage/theme-preference";

void SplashScreen.preventAutoHideAsync();

function AppNavigatorShell(): React.JSX.Element {
  const { theme, mode } = useTheme();
  const reducedMotion = useReducedMotion();

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.background.primary }]}>
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.background.primary },
          animation: reducedMotion ? "none" : "slide_from_right",
        }}
      >
        <Stack.Screen name="(tabs)" options={{ animation: "none" }} />
        <Stack.Screen name="game/[id]" />
        {__DEV__ ? <Stack.Screen name="dev/components" /> : null}
      </Stack>
    </View>
  );
}

export default function RootLayout(): React.JSX.Element | null {
  const systemColorScheme = useColorScheme();
  const [initialPreference, setInitialPreference] = useState<ThemePreference | null>(null);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            gcTime: 1000 * 60 * 30,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  const [fontsLoaded, fontError] = useFonts({
    Rajdhani_600SemiBold,
    Rajdhani_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    let active = true;
    void loadThemePreference().then((pref) => {
      if (active) setInitialPreference(pref);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if ((fontsLoaded || fontError) && initialPreference !== null) {
      void SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError, initialPreference]);

  if ((!fontsLoaded && !fontError) || initialPreference === null) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <DataSourceProvider>
          <ThemeProvider
            initialPreference={initialPreference}
            systemColorScheme={systemColorScheme}
            onPreferenceChange={(next) => void saveThemePreference(next)}
          >
            <AppNavigatorShell />
          </ThemeProvider>
        </DataSourceProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
