import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Switch, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Link } from "expo-router";
import { PASSWORD_MAX, validateBio, validateName, validateNewPassword } from "@/lib/account-form";
import { isModeratorRole } from "@/lib/permissions";
import { changePassword, finalizeAvatar, loadAccount, requestAvatarUpload, sendVerificationEmail, updateAccount } from "@/lib/api";
import { mediaUrl } from "@/lib/config";
import { useSession } from "@/lib/session-context";
import { palette, styles } from "@/lib/theme";
import { uploadWithProgress } from "@/lib/upload";
import type { Account } from "@/lib/types";
import { DangerButton, KeyboardScroll, Notice, PrimaryButton, SecondaryButton, errorMessage } from "@/components/ui";

type Msg = { text: string; tone: "info" | "error" } | null;

export default function AccountSettingsScreen() {
  const { session, signOut } = useSession();
  const [account, setAccount] = useState<Account | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [profileMsg, setProfileMsg] = useState<Msg>(null);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState<Msg>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordMsg, setPasswordMsg] = useState<Msg>(null);

  const [verifyMsg, setVerifyMsg] = useState<Msg>(null);

  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [privacyMsg, setPrivacyMsg] = useState<Msg>(null);

  useEffect(() => {
    let active = true;
    loadAccount()
      .then((loaded) => {
        if (!active) return;
        setAccount(loaded);
        setName(loaded.name ?? "");
        setBio(loaded.bio ?? "");
      })
      .catch((err) => active && setLoadError(errorMessage(err, "Could not load your account.")));
    return () => {
      active = false;
    };
  }, []);

  if (!account) {
    return (
      <View style={styles.rootCentered}>
        {loadError ? <Notice text={loadError} tone="error" /> : <ActivityIndicator color={palette.primary} />}
      </View>
    );
  }

  const isModerator = isModeratorRole(session?.user.role);

  async function saveProfile() {
    const profileError = validateName(name) ?? validateBio(bio);
    if (profileError) {
      setProfileMsg({ text: profileError, tone: "error" });
      return;
    }
    try {
      setAccount(await updateAccount({ name: name.trim(), bio: bio.trim() }));
      setProfileMsg({ text: "Profile saved.", tone: "info" });
    } catch (err) {
      setProfileMsg({ text: errorMessage(err, "Could not save your profile."), tone: "error" });
    }
  }

  async function setPrivateAccount(isPrivate: boolean) {
    try {
      setPrivacyBusy(true);
      setPrivacyMsg(null);
      const updated = await updateAccount({ profileVisibility: isPrivate ? "PRIVATE" : "PUBLIC" });
      setAccount(updated);
      setPrivacyMsg({ text: isPrivate ? "Your account is now private." : "Your account is now public.", tone: "info" });
    } catch (err) {
      setPrivacyMsg({ text: errorMessage(err, "Could not change your account privacy."), tone: "error" });
    } finally {
      setPrivacyBusy(false);
    }
  }

  async function chooseAvatar() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setAvatarMsg({ text: "Photo library permission is required.", tone: "error" });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;

    try {
      setAvatarBusy(true);
      setAvatarMsg(null);
      const type = asset.mimeType ?? "image/jpeg";
      const target = await requestAvatarUpload({ fileType: type, fileSize: asset.fileSize ?? 1 });
      await uploadWithProgress(target.uploadUrl, asset.uri, type).promise;
      await finalizeAvatar(target.storageKey);
      setAccount(await loadAccount());
      setAvatarMsg({ text: "Photo updated.", tone: "info" });
    } catch (err) {
      setAvatarMsg({ text: errorMessage(err, "Could not update your photo."), tone: "error" });
    } finally {
      setAvatarBusy(false);
    }
  }

  async function submitPassword() {
    const passwordError = validateNewPassword(newPassword);
    if (passwordError) {
      setPasswordMsg({ text: passwordError, tone: "error" });
      return;
    }
    if (currentPassword.length > PASSWORD_MAX) {
      setPasswordMsg({ text: `The current password must be at most ${PASSWORD_MAX} characters.`, tone: "error" });
      return;
    }
    if (currentPassword === newPassword) {
      setPasswordMsg({ text: "The new password must differ from the current password.", tone: "error" });
      return;
    }
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setPasswordMsg({ text: "Password changed. Other devices will be asked to sign in again.", tone: "info" });
    } catch (err) {
      setPasswordMsg({ text: errorMessage(err, "Could not change your password."), tone: "error" });
    }
  }

  async function resendVerification() {
    try {
      await sendVerificationEmail();
      setVerifyMsg({ text: "Verification email sent. Open the link in your browser.", tone: "info" });
    } catch (err) {
      setVerifyMsg({ text: errorMessage(err, "Could not send the email."), tone: "error" });
    }
  }

  return (
    <KeyboardScroll contentContainerStyle={styles.scroll}>
      <View style={styles.screenCard}>
        <Text style={styles.sectionTitle}>Profile</Text>
        {account.image ? <Image accessibilityLabel="Your profile photo" source={{ uri: mediaUrl(account.image) }} style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: palette.surface }} /> : null}
        <SecondaryButton label={avatarBusy ? "Uploading..." : "Change photo"} onPress={chooseAvatar} disabled={avatarBusy} />
        <Notice text={avatarMsg?.text ?? null} tone={avatarMsg?.tone} />
        <TextInput value={name} onChangeText={setName} placeholder="Name" placeholderTextColor={palette.muted} style={styles.input} />
        <TextInput value={bio} onChangeText={setBio} placeholder="Bio (optional)" placeholderTextColor={palette.muted} style={[styles.input, styles.textArea]} multiline maxLength={500} />
        <PrimaryButton label="Save profile" onPress={saveProfile} />
        <Notice text={profileMsg?.text ?? null} tone={profileMsg?.tone} />
      </View>

      <View style={styles.screenCard}>
        <Text style={styles.sectionTitle}>Privacy</Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 }}>
          <Text style={[styles.bodyText, { flex: 1 }]}>Private account</Text>
          <Switch
            value={account.profileVisibility === "PRIVATE"}
            onValueChange={setPrivateAccount}
            disabled={privacyBusy}
            accessibilityLabel="Private account"
            trackColor={{ false: palette.border, true: palette.secondary }}
            thumbColor={palette.paper}
          />
        </View>
        <Text style={styles.sectionMeta}>
          Only people you approve can see your public vehicles, events and photos. Anyone can still see your name, photo and bio. Switching back to public approves all pending requests.
        </Text>
        <Notice text={privacyMsg?.text ?? null} tone={privacyMsg?.tone} />
        <Link href="/account/follow-requests" style={styles.linkText}>
          Follow requests
        </Link>
      </View>

      <View style={styles.screenCard}>
        <Text style={styles.sectionTitle}>Email</Text>
        <Text style={styles.bodyText}>{account.email}</Text>
        {account.emailVerified ? (
          <Text style={{ color: palette.success, fontWeight: "700" }}>Verified</Text>
        ) : (
          <>
            <Text style={styles.sectionMeta}>Your email is not verified yet.</Text>
            <SecondaryButton label="Resend verification email" onPress={resendVerification} />
            <Notice text={verifyMsg?.text ?? null} tone={verifyMsg?.tone} />
          </>
        )}
      </View>

      <View style={styles.screenCard}>
        <Text style={styles.sectionTitle}>Change password</Text>
        <TextInput value={currentPassword} onChangeText={setCurrentPassword} placeholder="Current password" secureTextEntry placeholderTextColor={palette.muted} style={styles.input} />
        <TextInput value={newPassword} onChangeText={setNewPassword} placeholder="New password (8+ characters)" secureTextEntry placeholderTextColor={palette.muted} style={styles.input} />
        <PrimaryButton label="Change password" onPress={submitPassword} disabled={!currentPassword || !newPassword} />
        <Notice text={passwordMsg?.text ?? null} tone={passwordMsg?.tone} />
      </View>

      <View style={styles.screenCard}>
        <Text style={styles.sectionTitle}>More</Text>
        <Link href="/account/deleted" style={styles.linkText}>
          Deleted vehicles
        </Link>
        {isModerator ? (
          <Link href="/moderation/log" style={styles.linkText}>
            Moderation audit log
          </Link>
        ) : null}
        <DangerButton label="Sign out" onPress={() => signOut()} />
      </View>
    </KeyboardScroll>
  );
}
