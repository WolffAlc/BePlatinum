import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

export type HapticKind = "light" | "medium" | "success" | "warning";

/**
 * Feedback tátil seguro (no-op em Web ou em aparelhos sem motor háptico).
 */
export async function triggerHaptic(kind: HapticKind): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    switch (kind) {
      case "light":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        break;
      case "medium":
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        break;
      case "success":
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        break;
      case "warning":
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        break;
    }
  } catch {
    // Dispositivo sem suporte háptico ou permissão indisponível
  }
}
