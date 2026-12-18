import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@beplatinum/design-tokens";
import { EmptyState, Header, SearchInput, TrophyCount } from "@/components";
import { loadDevMocks } from "@/mocks/dev-only";

interface CompareRowProps {
  readonly label: string;
  readonly mine: string | number;
  readonly theirs: string | number;
  readonly mineHigher: boolean;
}

function CompareRow({ label, mine, theirs, mineHigher }: CompareRowProps): React.JSX.Element {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.compareRow,
        {
          borderBottomColor: theme.colors.border.subtle,
          paddingVertical: theme.spacing[2],
        },
      ]}
    >
      <Text
        style={[
          styles.compareVal,
          {
            color: mineHigher ? theme.colors.brand.accent : theme.colors.text.primary,
            fontFamily: theme.typography.fontFamily.display,
          },
        ]}
      >
        {mine}
      </Text>
      <Text
        style={[
          styles.compareLabel,
          {
            color: theme.colors.text.muted,
            fontFamily: theme.typography.fontFamily.bodySemiBold,
          },
        ]}
      >
        {label}
      </Text>
      <Text
        style={[
          styles.compareVal,
          {
            textAlign: "right",
            color: !mineHigher ? theme.colors.brand.accent : theme.colors.text.primary,
            fontFamily: theme.typography.fontFamily.display,
          },
        ]}
      >
        {theirs}
      </Text>
    </View>
  );
}

export function FriendsScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const devMocks = useMemo(() => loadDevMocks(), []);
  const myProfile = devMocks?.userProfile;
  const friends = useMemo(() => devMocks?.friends ?? [], [devMocks]);
  const [selectedFriendId, setSelectedFriendId] = useState(friends[0]?.id ?? "");

  const filteredFriends = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter((f) => f.psnId.toLowerCase().includes(q));
  }, [friends, query]);

  const selectedFriend = useMemo(
    () => friends.find((f) => f.id === selectedFriendId) ?? friends[0],
    [friends, selectedFriendId],
  );

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background.primary, paddingTop: insets.top },
      ]}
    >
      <Header title="Amigos & Comparar" subtitle="Compare coleções de troféus" />

      <ScrollView
        contentContainerStyle={{
          padding: theme.spacing[4],
          gap: theme.spacing[4],
          paddingBottom: theme.spacing[8],
        }}
      >
        <SearchInput
          value={query}
          onChangeText={setQuery}
          placeholder="Filtrar amigo por PSN ID..."
        />

        {/* Comparação Lado a Lado */}
        {selectedFriend && myProfile ? (
          <View
            style={[
              styles.compareCard,
              {
                backgroundColor: theme.colors.surface.level1,
                borderColor: theme.colors.border.luminous,
                borderRadius: theme.radius.lg,
                padding: theme.spacing[4],
                gap: theme.spacing[3],
              },
              theme.shadows.card,
            ]}
          >
            <View style={styles.compareHeader}>
              <Text
                style={{
                  color: theme.colors.brand.accent,
                  fontFamily: theme.typography.fontFamily.display,
                  fontSize: 18,
                }}
              >
                {myProfile.psnId}
              </Text>
              <Text
                style={{
                  color: theme.colors.text.muted,
                  fontFamily: theme.typography.fontFamily.bodySemiBold,
                  fontSize: 12,
                }}
              >
                VS
              </Text>
              <Text
                style={{
                  color: theme.colors.trophy.gold,
                  fontFamily: theme.typography.fontFamily.display,
                  fontSize: 18,
                }}
              >
                {selectedFriend.psnId}
              </Text>
            </View>

            <CompareRow
              label="Nível"
              mine={myProfile.level}
              theirs={selectedFriend.level}
              mineHigher={myProfile.level >= selectedFriend.level}
            />
            <CompareRow
              label="Platinas"
              mine={myProfile.trophyTotals.platinum}
              theirs={selectedFriend.trophyTotals.platinum}
              mineHigher={
                myProfile.trophyTotals.platinum >= selectedFriend.trophyTotals.platinum
              }
            />
            <CompareRow
              label="Total de troféus"
              mine={myProfile.trophyTotals.total}
              theirs={selectedFriend.trophyTotals.total}
              mineHigher={myProfile.trophyTotals.total >= selectedFriend.trophyTotals.total}
            />
            <CompareRow
              label="Conclusão média"
              mine={`${myProfile.completionRate}%`}
              theirs={`${selectedFriend.completionRate}%`}
              mineHigher={myProfile.completionRate >= selectedFriend.completionRate}
            />
            <CompareRow
              label="Raridade média"
              mine={`${myProfile.avgRarity}%`}
              theirs={`${selectedFriend.avgRarity}%`}
              mineHigher={myProfile.avgRarity <= selectedFriend.avgRarity}
            />

            <Text
              style={{
                color: theme.colors.text.secondary,
                fontFamily: theme.typography.fontFamily.bodyMedium,
                fontSize: 12,
                textAlign: "center",
              }}
            >
              {selectedFriend.sharedPlatinums} platinas conquistadas em comum
            </Text>
          </View>
        ) : (
          <EmptyState
            title="Comparação de amigos em breve"
            description="Conecte ou consulte perfis públicos na Fase 2 para comparar troféus e platinas lado a lado."
          />
        )}

        {/* Lista de Amigos */}
        <View style={{ gap: theme.spacing[2] }}>
          <Text
            style={{
              color: theme.colors.text.primary,
              fontFamily: theme.typography.fontFamily.display,
              fontSize: theme.typography.scale.h2.fontSize,
            }}
          >
            Lista de amigos
          </Text>

          {filteredFriends.map((friend) => {
            const isSelected = friend.id === selectedFriend?.id;
            return (
              <Pressable
                key={friend.id}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Comparar com ${friend.psnId}, nível ${friend.level}`}
                onPress={() => setSelectedFriendId(friend.id)}
                style={[
                  styles.friendCard,
                  {
                    backgroundColor: isSelected
                      ? theme.colors.surface.level2
                      : theme.colors.surface.level1,
                    borderColor: isSelected
                      ? theme.colors.brand.accent
                      : theme.colors.border.subtle,
                    borderRadius: theme.radius.md,
                    padding: theme.spacing[3],
                    gap: theme.spacing[3],
                  },
                ]}
              >
                <View
                  style={[
                    styles.avatar,
                    {
                      backgroundColor: theme.colors.surface.level3,
                      borderColor: friend.avatarAccent,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: theme.colors.text.primary,
                      fontFamily: theme.typography.fontFamily.display,
                      fontSize: 16,
                    }}
                  >
                    {friend.avatarInitials}
                  </Text>
                </View>

                <View style={styles.friendBody}>
                  <View style={styles.friendTop}>
                    <Text
                      style={{
                        color: theme.colors.text.primary,
                        fontFamily: theme.typography.fontFamily.display,
                        fontSize: 18,
                      }}
                    >
                      {friend.psnId}
                    </Text>
                    <Text
                      style={{
                        color: friend.isOnline
                          ? theme.colors.semantic.successText
                          : theme.colors.text.muted,
                        fontFamily: theme.typography.fontFamily.bodyMedium,
                        fontSize: 12,
                      }}
                    >
                      Nv. {friend.level}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.text.secondary,
                      fontFamily: theme.typography.fontFamily.body,
                      fontSize: 12,
                    }}
                  >
                    {friend.statusText}
                  </Text>
                </View>

                <TrophyCount type="platinum" count={friend.trophyTotals.platinum} compact />
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  compareCard: {
    borderWidth: 1,
  },
  compareHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  compareRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
  },
  compareVal: {
    flex: 1,
    fontSize: 18,
    fontVariant: ["tabular-nums"],
  },
  compareLabel: {
    flex: 1.4,
    textAlign: "center",
    fontSize: 12,
  },
  friendCard: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  friendBody: {
    flex: 1,
    gap: 2,
  },
  friendTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
});
