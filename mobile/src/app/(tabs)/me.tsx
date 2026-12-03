import { Link } from "expo-router";
import { View } from "react-native";
import { ProfileView } from "@/components/profile-view";
import { useSession } from "@/lib/session-context";
import { styles } from "@/lib/theme";

export default function MyProfileScreen() {
  const { session } = useSession();
  // The tab is unmounted by the auth guard on sign-out; render nothing for the frame in between.
  if (!session) return null;
  return (
    <View style={styles.root}>
      <View style={[styles.content, { flex: 0, paddingTop: 8, gap: 8, flexDirection: "row", justifyContent: "space-between" }]}>
        <Link href="/account/settings" style={styles.linkText}>
          Account settings
        </Link>
        <Link href="/account/deleted" style={styles.linkText}>
          Deleted vehicles
        </Link>
      </View>
      <ProfileView userId={session.user.id} />
    </View>
  );
}
