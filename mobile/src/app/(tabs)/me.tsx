import { useCallback, useState } from "react";
import { Link, useFocusEffect } from "expo-router";
import { View } from "react-native";
import { ProfileView } from "@/components/profile-view";
import { listFollowRequests } from "@/lib/api";
import { followRequestsLabel } from "@/lib/follow-requests";
import { useSession } from "@/lib/session-context";
import { styles } from "@/lib/theme";

export default function MyProfileScreen() {
  const { session } = useSession();
  const [pendingCount, setPendingCount] = useState<number | null>(null);

  // Refresh the badge whenever the tab is focused (e.g. back from the requests screen). Best effort: no badge on failure.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      listFollowRequests({ page: 1, pageSize: 1 })
        .then((result) => active && setPendingCount(result.pendingCount ?? null))
        .catch(() => active && setPendingCount(null));
      return () => {
        active = false;
      };
    }, []),
  );

  // The tab is unmounted by the auth guard on sign-out; render nothing for the frame in between.
  if (!session) return null;
  return (
    <View style={styles.root}>
      <View style={[styles.content, { flex: 0, paddingTop: 8, gap: 8, flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap" }]}>
        <Link href="/account/settings" style={styles.linkText}>
          Account settings
        </Link>
        <Link href="/account/follow-requests" style={styles.linkText}>
          {followRequestsLabel(pendingCount)}
        </Link>
        <Link href="/account/deleted" style={styles.linkText}>
          Deleted vehicles
        </Link>
      </View>
      <ProfileView userId={session.user.id} />
    </View>
  );
}
