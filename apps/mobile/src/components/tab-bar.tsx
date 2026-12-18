import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Tabs } from "expo-router";
import { Award, Compass, Home, User, Users } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";
import { triggerHaptic } from "@/core/haptics";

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

export function TabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: CustomTabBarProps): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: theme.colors.surface.level1,
          borderTopColor: theme.colors.border.subtle,
          paddingBottom: Math.max(insets.bottom, theme.spacing[2]),
          paddingTop: theme.spacing[2],
          zIndex: theme.zIndex.tabBar,
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const descriptor = descriptors[route.key];
        const options = descriptor?.options;
        const label = typeof options?.title === "string" ? options.title : route.name;
        const isFocused = state.index === index;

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
              {
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            {isFocused ? (
              <View
                style={[
                  styles.activePill,
                  {
                    backgroundColor: theme.colors.brand.accent,
                    borderRadius: theme.radius.full,
                  },
                  theme.shadows.glowCyan,
                ]}
              />
            ) : (
              <View style={styles.inactivePill} />
            )}
            {renderTabIcon(route.name, color, 20)}
            <Text
              numberOfLines={1}
              style={{
                color,
                fontFamily: isFocused
                  ? theme.typography.fontFamily.bodySemiBold
                  : theme.typography.fontFamily.bodyMedium,
                fontSize: 11,
                marginTop: 2,
              }}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: "row",
    borderTopWidth: 1,
    paddingHorizontal: 8,
  },
  tabItem: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  activePill: {
    width: 24,
    height: 3,
    marginBottom: 4,
  },
  inactivePill: {
    width: 24,
    height: 3,
    marginBottom: 4,
  },
});
