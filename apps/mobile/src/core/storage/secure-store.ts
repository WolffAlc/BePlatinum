import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

function assertSafeKey(key: string): string {
  const sanitized = key.trim();
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(sanitized)) {
    throw new Error("Chave inválida para SecureStore.");
  }
  return sanitized;
}

/**
 * Wrapper seguro de persistência local (Keychain no iOS / Keystore no Android).
 * Não utiliza AsyncStorage em texto plano nem localStorage na Web para segredos.
 */
export async function saveSecureItem(key: string, value: string): Promise<void> {
  const safeKey = assertSafeKey(key);
  if (Platform.OS === "web") {
    return;
  }
  await SecureStore.setItemAsync(safeKey, value, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function getSecureItem(key: string): Promise<string | null> {
  const safeKey = assertSafeKey(key);
  if (Platform.OS === "web") {
    return null;
  }
  return SecureStore.getItemAsync(safeKey);
}

export async function deleteSecureItem(key: string): Promise<void> {
  const safeKey = assertSafeKey(key);
  if (Platform.OS === "web") {
    return;
  }
  await SecureStore.deleteItemAsync(safeKey);
}
