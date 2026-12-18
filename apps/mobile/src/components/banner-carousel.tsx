import React, { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Sparkles } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";
import { triggerHaptic } from "@/core/haptics";

export interface BannerItem {
  readonly id: string;
  readonly badge: string;
  readonly title: string;
  readonly subtitle: string;
  readonly ctaLabel: string;
  readonly tone?: "cta" | "hero";
  readonly onPress?: () => void;
}

export interface BannerCarouselProps {
  readonly banners: readonly BannerItem[];
}

export function BannerCarousel({ banners }: BannerCarouselProps): React.JSX.Element | null {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const [activeIndex, setActiveIndex] = useState(0);

  if (banners.length === 0) return null;

  const cardWidth = Math.max(260, Math.min(360, width - theme.spacing[8] - 12));
  const snapStep = cardWidth + theme.spacing[3];

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = event.nativeEvent.contentOffset.x;
    const idx = Math.max(0, Math.min(banners.length - 1, Math.round(x / snapStep)));
    if (idx !== activeIndex) setActiveIndex(idx);
  };

  return (
    <View style={{ gap: theme.spacing[2] }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={snapStep}
        snapToAlignment="start"
        onScroll={handleScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ gap: theme.spacing[3] }}
      >
        {banners.map((banner) => {
          const isCta = banner.tone === "cta";
          const gradColors = isCta ? theme.gradients.cta : theme.gradients.hero;
          const titleColor = isCta ? theme.colors.text.onPrimary : theme.colors.text.primary;
          const subColor = isCta ? "rgba(255,255,255,0.88)" : theme.colors.text.secondary;

          return (
            <Pressable
              key={banner.id}
              accessibilityRole="button"
              accessibilityLabel={`${banner.title}. ${banner.ctaLabel}`}
              onPress={() => {
                void triggerHaptic("light");
                banner.onPress?.();
              }}
              style={({ pressed }) => [
                styles.cardWrap,
                {
                  width: cardWidth,
                  borderRadius: theme.radius.lg,
                  borderColor: isCta ? theme.colors.brand.accent : theme.colors.border.luminous,
                  opacity: pressed ? 0.92 : 1,
                },
                theme.shadows.card,
              ]}
            >
              <LinearGradient
                colors={gradColors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.cardGradient, { padding: theme.spacing[4], gap: theme.spacing[2] }]}
              >
                <View style={styles.badgeRow}>
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor: isCta
                          ? "rgba(255,255,255,0.18)"
                          : theme.colors.brand.accentSoft,
                        borderRadius: theme.radius.full,
                      },
                    ]}
                  >
                    <Sparkles
                      size={12}
                      color={isCta ? "#FFFFFF" : theme.colors.brand.accent}
                    />
                    <Text
                      style={{
                        color: isCta ? "#FFFFFF" : theme.colors.brand.accent,
                        fontFamily: theme.typography.fontFamily.bodySemiBold,
                        fontSize: 11,
                      }}
                    >
                      {banner.badge}
                    </Text>
                  </View>
                </View>

                <Text
                  numberOfLines={1}
                  style={{
                    color: titleColor,
                    fontFamily: theme.typography.fontFamily.display,
                    fontSize: theme.typography.scale.h2.fontSize,
                  }}
                >
                  {banner.title}
                </Text>
                <Text
                  numberOfLines={2}
                  style={{
                    color: subColor,
                    fontFamily: theme.typography.fontFamily.body,
                    fontSize: 13,
                    lineHeight: 18,
                  }}
                >
                  {banner.subtitle}
                </Text>
                <Text
                  style={{
                    color: isCta ? "#FFFFFF" : theme.colors.brand.accent,
                    fontFamily: theme.typography.fontFamily.bodySemiBold,
                    fontSize: 12,
                    marginTop: 2,
                  }}
                >
                  {banner.ctaLabel} →
                </Text>
              </LinearGradient>
            </Pressable>
          );
        })}
      </ScrollView>

      {banners.length > 1 ? (
        <View style={styles.dots}>
          {banners.map((b, i) => (
            <View
              key={b.id}
              style={[
                styles.dot,
                {
                  width: i === activeIndex ? 18 : 6,
                  backgroundColor:
                    i === activeIndex ? theme.colors.brand.accent : theme.colors.border.subtle,
                },
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  cardWrap: {
    overflow: "hidden",
    borderWidth: 1,
  },
  cardGradient: {
    minHeight: 136,
    justifyContent: "space-between",
  },
  badgeRow: {
    flexDirection: "row",
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  dots: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  dot: {
    height: 6,
    borderRadius: 999,
  },
});
