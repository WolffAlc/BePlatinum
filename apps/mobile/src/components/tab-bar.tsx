import React from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import type { Tabs } from "expo-router";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useReducedMotion } from "react-native-reanimated";
import { Award, Compass, Home, User, Users } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";
import { triggerHaptic } from "@/core/haptics";
import { shouldUseNativeBlur } from "./glass-policy";

type CustomTabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>>[0];

function renderTabIcon(routeName: string, color: string, size: number): React.JSX.Element {
  switch (routeName) {
    case "index":
      return <Home size={size} color={color} />;
    case "trophies":
      return <Award size={size} color={color} />;
    case "roadmap":
      return <Compass size={size} color={color} />;
    case "friends":
      return <Users size={size} color={color} />;
    case "profile":
      return <User size={size} color={color} />;
    default:
      return <Home size={size} color={color} />;
  }
}

/**
 * Tab bar flutuante curva com botão central destacado para Roadmap,
 * mantendo fallback sólido em Android < API 31 ou "Reduzir movimento".
 */
export function FloatingTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: CustomTabBarProps): React.JSX.Element {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();

  const androidApiLevel =
    Platform.OS === "android" ? Number(Platform.Version) || 30 : undefined;
  const useBlur = shouldUseNativeBlur({
    platformOs: Platform.OS,
    androidApiLevel,
    reducedMotion,
  });

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.outerHost,
        {
          paddingBottom: Math.max(insets.bottom, theme.spacing[2]),
          paddingHorizontal: theme.spacing[3],
          zIndex: theme.zIndex.tabBar,
          backgroundColor: theme.colors.background.primary,
        },
      ]}
    >
      <View
        style={[
          styles.floatingPill,
          {
            borderRadius: theme.radius.xl,
            borderColor: theme.glass.borderEdge,
            borderTopColor: theme.glass.borderTop,
            backgroundColor: useBlur ? theme.glass.surface : theme.glass.fallbackSurface,
          },
          theme.shadows.floatingNav,
        ]}
      >
        {useBlur ? (
          <BlurView
            intensity={theme.glass.blurIntensity}
            tint={theme.glass.tint}
            style={[StyleSheet.absoluteFill, { borderRadius: theme.radius.xl, overflow: "hidden" }]}
          />
        ) : null}

        {state.routes.map((route, index) => {
          const descriptor = descriptors[route.key];
          const options = descriptor?.options;
          const label = typeof options?.title === "string" ? options.title : route.name;
          const isFocused = state.index === index;
          const isCenter = route.name === "roadmap";

          const onPress = () => {
            const event = emitter.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              void triggerHaptic("light");
              navigateToTab(route.key);
            }
          };

          if (isCenter) {
            return (
              <Pressable
                key={route.key}
                testID={`tab-${route.name}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: isFocused }}
                accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
                onPress={onPress}
                style={({ pressed }) => [
                  styles.centerSlot,
                  { opacity: pressed ? 0.9 : 1, transform: [{ scale: pressed ? 0.95 : 1 }] },
                ]}
              >
                <LinearGradient
                  colors={isFocused ? theme.gradients.platinum : theme.gradients.cta}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[
                    styles.centerOrb,
                    {
                      borderColor: theme.colors.background.primary,
                    },
                    theme.shadows.glowPrimary,
                  ]}
                >
                  {renderTabIcon(
                    route.name,
                    isFocused && theme.mode === "dark"
                      ? theme.colors.text.onAccent
                      : theme.colors.text.onPrimary,
                    22,
                  )}
                </LinearGradient>
                <Text
                  numberOfLines={1}
                  style={{
                    color: isFocused ? theme.colors.brand.accent : theme.colors.text.secondary,
                    fontFamily: theme.typography.fontFamily.bodySemiBold,
                    fontSize: 10,
                    marginTop: 2,
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          }

          const color = isFocused ? theme.colors.brand.accent : theme.colors.text.muted;

          return (
            <Pressable
              key={route.key}
              testID={`tab-${route.name}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
              onPress={onPress}
              style={({ pressed }) => [
                styles.tabItem,
                { opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <View
                style={[
                  styles.activePill,
                  {
                    backgroundColor: isFocused ? theme.colors.brand.accentSoft : "transparent",
                    borderRadius: theme.radius.full,
                  },
                ]}
              >
                {renderTabIcon(route.name, color, 20)}
              </View>
              <Text
                numberOfLines={1}
                style={{
                  color,
                  fontFamily: isFocused
                    ? theme.typography.fontFamily.bodySemiBold
                    : theme.typography.fontFamily.body,
                  fontSize: 11,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export const TabBar = FloatingTabBar;

const styles = StyleSheet.create({
  outerHost: {
    paddingTop: 10,
  },
  floatingPill: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    minHeight: 62,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  tabItem: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  activePill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  centerSlot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -18,
  },
  centerOrb: {
    width: 50,
    height: 50,
    borderRadius: 999,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
});
