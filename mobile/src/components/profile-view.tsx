import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { Link, useRouter } from "expo-router";
import { isModeratorRole } from "@/lib/permissions";
import { followUser, listOwnReports, loadProfile, unfollowUser } from "@/lib/api";
import { mediaUrl } from "@/lib/config";
import { classifyLoadFailure } from "@/lib/load-failure";
import { useSession } from "@/lib/session-context";
import { palette, styles } from "@/lib/theme";
import { HIT_SLOP_BUTTON } from "@/lib/touch";
import { BanControl } from "@/components/ban-control";
import { SecondaryButton, errorMessage } from "@/components/ui";
import type { OwnReport, Profile } from "@/lib/types";

export function ProfileView({ userId }: { userId: string }) {
  const router = useRouter();
  const { session } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);
  const [notFoundTitle, setNotFoundTitle] = useState<string | null>(null);
  const [ownReports, setOwnReports] = useState<OwnReport[] | null>(null);
  const isSelf = userId === session?.user.id;

  useEffect(() => {
    if (!isSelf) return;
    let active = true;
    listOwnReports()
      .then((payload) => {
        if (active) setOwnReports(payload.items);
      })
      .catch(() => {
        if (active) setOwnReports([]);
      });
    return () => {
      active = false;
    };
  }, [isSelf]);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        setLoading(true);
        setMessage(null);
        setNotFoundTitle(null);
        const payload = await loadProfile(userId);
        if (!active) return;
        setProfile(payload);
        setFollowing(payload.relationship.isFollowing);
      } catch (err) {
        if (active) {
          const failure = classifyLoadFailure(err, "User not found", "Failed to load profile.");
          if (failure.kind === "not-found") setNotFoundTitle(failure.title);
          else setMessage(failure.message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [userId]);

  async function toggleFollow() {
    try {
      if (following) {
        await unfollowUser(userId);
        setFollowing(false);
      } else {
        await followUser(userId);
        setFollowing(true);
      }
    } catch (err) {
      setMessage(errorMessage(err, "Follow action failed."));
    }
  }

  const isModerator = isModeratorRole(session?.user.role);

  if (notFoundTitle) {
    return (
      <View style={styles.rootCentered}>
        <Text style={styles.sectionTitle}>{notFoundTitle}</Text>
        <Text style={styles.sectionMeta}>This account may have been removed.</Text>
        <SecondaryButton label="Go back" onPress={() => router.back()} />
      </View>
    );
  }

  if (loading || !profile) {
    return (
      <View style={styles.rootCentered}>
        <ActivityIndicator color={palette.primary} />
        {message ? <Text style={styles.errorText}>{message}</Text> : null}
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.screenCard}>
        <Text style={styles.kicker}>Community profile</Text>
        {profile.user.image ? <Image source={{ uri: mediaUrl(profile.user.image) }} style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: palette.surface }} /> : null}
        <Text style={styles.heroTitle}>{profile.user.name ?? "User profile"}</Text>
        <Text style={styles.sectionMeta}>{profile.user.email ?? "No email available"}</Text>
        <Text style={styles.bodyText}>
          {typeof profile.user.profile === "object" && profile.user.profile ? JSON.stringify(profile.user.profile) : "No bio added yet."}
        </Text>
        {userId === session?.user.id ? (
          <Link href="/account/settings" style={styles.linkText}>
            Account settings
          </Link>
        ) : null}
        {userId !== session?.user.id ? (
          <Pressable hitSlop={HIT_SLOP_BUTTON} accessibilityRole="button" accessibilityLabel={following ? "Unfollow this user" : "Follow this user"} onPress={toggleFollow} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>{following ? "Unfollow" : "Follow"}</Text>
          </Pressable>
        ) : null}
        <View style={styles.chipRow}>
          <View style={styles.chip}><Text style={styles.chipText}>Vehicles: {profile.stats.vehicleCount}</Text></View>
          <View style={styles.chip}><Text style={styles.chipText}>Followers: {profile.stats.followerCount}</Text></View>
          <View style={styles.chip}><Text style={styles.chipText}>Following: {profile.stats.followingCount}</Text></View>
        </View>
      </View>

      <View style={styles.screenCard}>
        <Text style={styles.sectionTitle}>Vehicles</Text>
        {profile.vehicles.map((vehicle) => (
          <Pressable key={vehicle.id} style={styles.listCard} onPress={() => router.push({ pathname: "/vehicles/[id]", params: { id: vehicle.id } })}>
            <Text style={styles.cardTitle}>{vehicle.manufacturer} {vehicle.model}</Text>
            <Text style={styles.cardMeta}>{vehicle.uniqueIdentifier}</Text>
            <Text style={styles.cardMeta}>{vehicle.licensePlate ?? "Not set"}</Text>
          </Pressable>
        ))}
      </View>

      {isSelf && ownReports ? (
        <View style={styles.screenCard}>
          <Text style={styles.sectionTitle}>My reports</Text>
          {ownReports.length === 0 ? <Text style={styles.sectionMeta}>You have not reported anything.</Text> : null}
          {ownReports.map((report) => (
            <View key={report.id} style={styles.listCard}>
              <Text style={styles.cardTitle}>
                {report.vehicle ? `${report.vehicle.manufacturer} ${report.vehicle.model} (${report.vehicle.year})` : "Vehicle unavailable"}
              </Text>
              <Text style={styles.cardMeta}>{report.status} - {new Date(report.createdAt).toLocaleDateString()}</Text>
              <Text style={styles.cardMeta}>{report.reason}</Text>
            </View>
          ))}
        </View>
      ) : null}

      {isModerator && userId !== session?.user.id ? <BanControl userId={userId} userName={profile.user.name ?? "This user"} /> : null}
      {message ? <Text style={styles.sectionMeta}>{message}</Text> : null}
    </ScrollView>
  );
}
