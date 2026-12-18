import React, { useEffect } from "react";
import { Modal, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@beplatinum/design-tokens";
import { triggerHaptic } from "@/core/haptics";
import { Button } from "./button";
import { TrophyIcon } from "./trophy-icon";

export interface PlatinumUnlockAnimationProps {
  readonly visible: boolean;
  readonly trophyTitle: string;
  readonly gameTitle: string;
  readonly onClose: () => void;
}

/**
 * Celebração sutil de platina conquistada na UI thread (transform + opacity apenas)
 * com fallback imediato para usuários com movimento reduzido.
 */
export function PlatinumUnlockAnimation({
  visible,
  trophyTitle,
  gameTitle,
  onClose,
}: PlatinumUnlockAnimationProps): React.JSX.Element {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();

  const cardScale = useSharedValue(0.92);
  const cardOpacity = useSharedValue(0);
  const ringScale = useSharedValue(0.8);
  const ringOpacity = useSharedValue(0);
  const sparkleBurst = useSharedValue(0);

  useEffect(() => {
    if (!visible) {
      cardScale.value = 0.92;
      cardOpacity.value = 0;
      ringScale.value = 0.8;
      ringOpacity.value = 0;
      sparkleBurst.value = 0;
      return;
    }

    void triggerHaptic("success");

    if (reducedMotion) {
      cardScale.value = 1;
      cardOpacity.value = 1;
      ringScale.value = 1;
      ringOpacity.value = 0.35;
      sparkleBurst.value = 0;
      return;
    }

    cardOpacity.value = withTiming(1, {
      duration: theme.animation.duration.normal,
      easing: Easing.out(Easing.cubic),
    });
    cardScale.value = withSpring(1, { damping: 14, stiffness: 160, mass: 0.9 });

    ringOpacity.value = withDelay(
      120,
      withSequence(withTiming(0.7, { duration: 240 }), withTiming(0.15, { duration: 680 })),
    );
    ringScale.value = withDelay(
      120,
      withTiming(1.45, { duration: 920, easing: Easing.out(Easing.quad) }),
    );
    sparkleBurst.value = withDelay(
      100,
      withSequence(
        withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 540, easing: Easing.in(Easing.quad) }),
      ),
    );
  }, [
    cardOpacity,
    cardScale,
    reducedMotion,
    ringOpacity,
    ringScale,
    sparkleBurst,
    theme.animation.duration.normal,
    visible,
  ]);

  const cardAnimatedStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [{ scale: cardScale.value }],
  }));

  const ringAnimatedStyle = useAnimatedStyle(() => ({
    opacity: ringOpacity.value,
    transform: [{ scale: ringScale.value }],
  }));

  const sparkleTopStyle = useAnimatedStyle(() => ({
    opacity: sparkleBurst.value,
    transform: [{ translateY: -22 * sparkleBurst.value }, { scale: 0.7 + 0.5 * sparkleBurst.value }],
  }));

  const sparkleLeftStyle = useAnimatedStyle(() => ({
    opacity: sparkleBurst.value,
    transform: [{ translateX: -32 * sparkleBurst.value }, { translateY: -10 * sparkleBurst.value }],
  }));

  const sparkleRightStyle = useAnimatedStyle(() => ({
    opacity: sparkleBurst.value,
    transform: [{ translateX: 32 * sparkleBurst.value }, { translateY: -10 * sparkleBurst.value }],
  }));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View
        style={[
          styles.backdrop,
          { backgroundColor: theme.colors.background.scrim, zIndex: theme.zIndex.modal },
        ]}
      >
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface.level2,
              borderColor: theme.colors.trophy.platinum,
              borderRadius: theme.radius.xl,
              padding: theme.spacing[6],
              gap: theme.spacing[4],
            },
            theme.shadows.glowPlatinum,
            cardAnimatedStyle,
          ]}
        >
          <View style={styles.crestContainer}>
            <Animated.View
              style={[
                styles.sparkleDot,
                { backgroundColor: theme.colors.brand.accent },
                sparkleTopStyle,
              ]}
            />
            <Animated.View
              style={[
                styles.sparkleDot,
                { backgroundColor: theme.colors.trophy.platinum },
                sparkleLeftStyle,
              ]}
            />
            <Animated.View
              style={[
                styles.sparkleDot,
                { backgroundColor: theme.colors.trophy.gold },
                sparkleRightStyle,
              ]}
            />
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  borderColor: theme.colors.brand.accent,
                },
                ringAnimatedStyle,
              ]}
            />
            <View
              style={[
                styles.crestBadge,
                {
                  backgroundColor: theme.colors.surface.level3,
                  borderColor: theme.colors.trophy.platinum,
                },
              ]}
            >
              <TrophyIcon type="platinum" size={44} />
            </View>
          </View>

          <View style={styles.textBlock}>
            <Text
              style={{
                color: theme.colors.brand.accent,
                fontFamily: theme.typography.fontFamily.bodySemiBold,
                fontSize: theme.typography.scale.label.fontSize,
                letterSpacing: 1.4,
                textTransform: "uppercase",
              }}
            >
              Platina Conquistada
            </Text>
            <Text
              style={[
                styles.title,
                {
                  color: theme.colors.trophy.platinum,
                  fontFamily: theme.typography.fontFamily.display,
                  fontSize: theme.typography.scale.display.fontSize,
                },
              ]}
            >
              {trophyTitle}
            </Text>
            <Text
              style={{
                color: theme.colors.text.secondary,
                fontFamily: theme.typography.fontFamily.body,
                fontSize: theme.typography.scale.body.fontSize,
                textAlign: "center",
              }}
            >
              100% dos troféus concluídos em {gameTitle}
            </Text>
          </View>

          <Button label="Continuar caçada" onPress={onClose} fullWidth />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    borderWidth: 1.5,
    alignItems: "center",
  },
  crestContainer: {
    width: 104,
    height: 104,
    alignItems: "center",
    justifyContent: "center",
  },
  pulseRing: {
    position: "absolute",
    width: 88,
    height: 88,
    borderRadius: 999,
    borderWidth: 2,
  },
  sparkleDot: {
    position: "absolute",
    width: 8,
    height: 8,
    borderRadius: 2,
    transform: [{ rotate: "45deg" }],
  },
  crestBadge: {
    width: 80,
    height: 80,
    borderRadius: 999,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  textBlock: {
    alignItems: "center",
    gap: 6,
  },
  title: {
    textAlign: "center",
  },
});
