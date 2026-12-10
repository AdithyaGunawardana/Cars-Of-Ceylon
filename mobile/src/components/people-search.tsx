import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { searchUsers } from "@/lib/api";
import { mediaUrl } from "@/lib/config";
import { useDebouncedValue } from "@/lib/hooks";
import { isModeratorRole } from "@/lib/permissions";
import { useSession } from "@/lib/session-context";
import { palette, styles } from "@/lib/theme";
import type { Pagination, UserSearchItem } from "@/lib/types";
import { checkUserQuery, hasMoreUsers, mergeUserPages, USER_SEARCH_MAX_QUERY, USER_SEARCH_PAGE_SIZE, userCountsLabel, userDisplayName, userQueryHint, userRowAccessibilityLabel } from "@/lib/user-search";
import { Notice, SecondaryButton, errorMessage } from "@/components/ui";

const AVATAR = 48;
const emptyPagination: Pagination = { page: 1, pageSize: USER_SEARCH_PAGE_SIZE, total: 0, totalPages: 0 };

/** People mode of the search tab: debounced name search against GET /api/users with "Load more" paging. */
export function PeopleSearch({ toggle }: { toggle: ReactNode }) {
  const router = useRouter();
  const { session } = useSession();
  const moderator = isModeratorRole(session?.user.role);
  const [text, setText] = useState("");
  // Paging belongs to one query: a different query always starts again from page 1.
  const [paging, setPaging] = useState({ q: "", page: 1 });
  const [reloadKey, setReloadKey] = useState(0);
  const [items, setItems] = useState<UserSearchItem[]>([]);
  const [pagination, setPagination] = useState<Pagination>(emptyPagination);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const debounced = useDebouncedValue(text);
  const check = useMemo(() => checkUserQuery(debounced), [debounced]);
  const q = check.ok ? check.q : null;
  const hint = userQueryHint(text);

  const page = paging.q === q ? paging.page : 1;

  useEffect(() => {
    if (!q) return;
    let active = true;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const payload = await searchUsers({ q, page, pageSize: USER_SEARCH_PAGE_SIZE });
        if (!active) return;
        setItems((current) => (page === 1 ? payload.items : mergeUserPages(current, payload.items)));
        setPagination(payload.pagination);
      } catch (err) {
        if (active) setError(errorMessage(err, "Failed to search people."));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [q, page, reloadKey]);

  const header = (
    <View style={{ gap: 12, paddingBottom: 4 }}>
      <View>
        <Text style={styles.sectionTitle}>Find people</Text>
        <Text style={styles.sectionMeta}>Search collectors and owners by name.</Text>
      </View>
      {toggle}
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Search people by name..."
        placeholderTextColor={palette.muted}
        accessibilityLabel="Search people by name"
        style={styles.input}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        maxLength={USER_SEARCH_MAX_QUERY}
      />
      {hint ? <Text style={styles.sectionMeta}>{hint}</Text> : null}
      {loading && q ? <ActivityIndicator color={palette.primary} /> : null}
      <Notice text={q ? error : null} tone="error" />
    </View>
  );

  const showEmpty = Boolean(q) && !loading && !error && items.length === 0;

  return (
    <FlatList
      data={q ? items : []}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
      refreshing={false}
      onRefresh={q ? () => { setPaging({ q: q ?? "", page: 1 }); setReloadKey((key) => key + 1); } : undefined}
      ListHeaderComponent={header}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={userRowAccessibilityLabel(item)}
          style={[styles.listCard, { minHeight: 44 }]}
          onPress={() => router.push({ pathname: "/users/[id]", params: { id: item.id } })}
        >
          <View style={styles.cardRow}>
            {item.image ? (
              <Image
                accessibilityLabel={`${userDisplayName(item)} profile photo`}
                source={{ uri: mediaUrl(item.image) }}
                style={{ width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, backgroundColor: palette.surface }}
              />
            ) : null}
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{userDisplayName(item)}</Text>
              {item.bio ? <Text style={styles.cardMeta} numberOfLines={2}>{item.bio}</Text> : null}
              <Text style={styles.cardMeta}>{userCountsLabel(item)}</Text>
              {moderator && item.email ? <Text style={styles.cardMeta}>{item.email}</Text> : null}
              {moderator && item.banned ? <Text style={styles.errorText}>Suspended</Text> : null}
            </View>
          </View>
        </Pressable>
      )}
      ListEmptyComponent={showEmpty ? <Text style={styles.sectionMeta}>No people matched your search.</Text> : undefined}
      ListFooterComponent={
        q && !error && hasMoreUsers(pagination) ? (
          <View style={styles.paginationRow}>
            <SecondaryButton label="Load more" onPress={() => setPaging({ q: q ?? "", page: page + 1 })} disabled={loading} />
          </View>
        ) : undefined
      }
    />
  );
}
