import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, ScrollView, Text, View } from "react-native";
import { Link } from "expo-router";
import { listFollowRequests, respondToFollowRequest } from "@/lib/api";
import { mediaUrl } from "@/lib/config";
import { FOLLOW_REQUESTS_PAGE_SIZE, mergeFollowRequests, removeFollowRequest } from "@/lib/follow-requests";
import { formatDate } from "@/lib/format";
import { palette, styles } from "@/lib/theme";
import type { FollowRequest } from "@/lib/types";
import { Notice, PrimaryButton, SecondaryButton, errorMessage } from "@/components/ui";

export default function FollowRequestsScreen() {
  const [items, setItems] = useState<FollowRequest[] | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: "info" | "error" } | null>(null);

  const loadPage = useCallback(async (next: number) => {
    const result = await listFollowRequests({ page: next, pageSize: FOLLOW_REQUESTS_PAGE_SIZE });
    setPage(result.pagination.page);
    setTotalPages(result.pagination.totalPages);
    setItems((current) => (next === 1 ? result.items : mergeFollowRequests(current ?? [], result.items)));
  }, []);

  useEffect(() => {
    let active = true;
    // Load once on open; state is set after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadPage(1).catch((err) => {
      if (active) setLoadError(errorMessage(err, "Could not load follow requests."));
    });
    return () => {
      active = false;
    };
  }, [loadPage]);

  async function loadMore() {
    setLoadingMore(true);
    setMessage(null);
    try {
      await loadPage(page + 1);
    } catch (err) {
      setMessage({ text: errorMessage(err, "Could not load more requests."), tone: "error" });
    } finally {
      setLoadingMore(false);
    }
  }

  async function respond(followerId: string, action: "accept" | "decline") {
    setBusyId(followerId);
    setMessage(null);
    try {
      await respondToFollowRequest(followerId, action);
      setItems((current) => removeFollowRequest(current ?? [], followerId));
    } catch (err) {
      setMessage({ text: errorMessage(err, action === "accept" ? "Could not accept the request." : "Could not decline the request."), tone: "error" });
    } finally {
      setBusyId(null);
    }
  }

  if (loadError && !items) {
    return (
      <View style={styles.rootCentered}>
        <Notice text={loadError} tone="error" />
      </View>
    );
  }

  if (!items) {
    return (
      <View style={styles.rootCentered}>
        <ActivityIndicator color={palette.primary} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.screenCard}>
        <Text style={styles.sectionTitle}>Follow requests</Text>
        <Notice text={message?.text ?? null} tone={message?.tone} />
        {items.length === 0 ? <Text style={styles.sectionMeta}>No pending requests</Text> : null}
        {items.map((item) => {
          const busy = busyId === item.followerId;
          const name = item.name ?? "Unnamed user";
          return (
            <View key={item.followerId} style={styles.listCard}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                {item.image ? <Image accessibilityLabel={`${name} profile photo`} source={{ uri: mediaUrl(item.image) }} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: palette.surface }} /> : null}
                <View style={{ flex: 1 }}>
                  <Link href={{ pathname: "/users/[id]", params: { id: item.followerId } }} style={styles.linkText}>
                    {name}
                  </Link>
                  <Text style={styles.cardMeta}>{formatDate(item.createdAt)}</Text>
                </View>
              </View>
              <PrimaryButton label="Accept" accessibilityLabel={`Accept request from ${name}`} onPress={() => respond(item.followerId, "accept")} disabled={busy} />
              <SecondaryButton label="Decline" accessibilityLabel={`Decline request from ${name}`} onPress={() => respond(item.followerId, "decline")} disabled={busy} />
            </View>
          );
        })}
        {page < totalPages ? <SecondaryButton label={loadingMore ? "Loading..." : "Load more"} onPress={loadMore} disabled={loadingMore} /> : null}
      </View>
    </ScrollView>
  );
}
