import React, { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { Search, X } from "lucide-react-native";
import { useTheme } from "@beplatinum/design-tokens";

export interface SearchInputProps {
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly placeholder?: string;
  readonly accessibilityLabel?: string;
  readonly maxLength?: number;
  readonly onSubmitEditing?: () => void;
  readonly testID?: string;
}

export function SearchInput({
  value,
  onChangeText,
  placeholder = "Buscar jogos ou troféus...",
  accessibilityLabel = "Campo de busca",
  maxLength = 120,
  onSubmitEditing,
  testID,
}: SearchInputProps): React.JSX.Element {
  const { theme } = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View
      style={[
        styles.container,
        {
          minHeight: 48,
          backgroundColor: theme.colors.surface.level2,
          borderColor: focused ? theme.colors.border.focus : theme.colors.border.subtle,
          borderRadius: theme.radius.md,
          paddingLeft: theme.spacing[3],
          paddingRight: theme.spacing[1],
        },
        focused ? theme.shadows.glowCyan : undefined,
      ]}
    >
      <Search size={18} color={focused ? theme.colors.brand.accent : theme.colors.text.muted} />
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={onSubmitEditing}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.text.muted}
        accessibilityLabel={accessibilityLabel}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        maxLength={maxLength}
        style={[
          styles.input,
          {
            color: theme.colors.text.primary,
            fontFamily: theme.typography.fontFamily.body,
            fontSize: theme.typography.scale.body.fontSize,
          },
        ]}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Limpar busca"
          onPress={() => onChangeText("")}
          style={styles.clearBtn}
        >
          <X size={18} color={theme.colors.text.secondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 8,
  },
  clearBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
