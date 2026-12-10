import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { createReport, listReports, updateReportStatus } from "@/lib/api";
import { useSession } from "@/lib/session-context";
import { palette, styles } from "@/lib/theme";
import { HIT_SLOP_BUTTON, HIT_SLOP_LINK } from "@/lib/touch";
import { SecondaryButton, TabButton, errorMessage } from "@/components/ui";
import { REPORT_PAGE_SIZE, REPORT_STATUS_FILTERS, reporterLabel, canGoNext, canGoPrev, changeStatus, clampPage, goToPage, initialQueueState } from "@/lib/report-queue";
import { isValidReportReason } from "@/lib/report-form";
import { isModeratorRole } from "@/lib/permissions";
import type { Pagination, ReportItem } from "@/lib/types";

export default function ReportsScreen() {
  const router = useRouter();
  const { session } = useSession();
  const [vehicleId, setVehicleId] = useState("");
  const [reason, setReason] = useState("");
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [queue, setQueue] = useState(initialQueueState);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const { status, page } = queue;
  // Role comes from the web session (UI hint only; the API re-checks permissions on every call).
  const isModerator = isModeratorRole(session?.user.role);
  // Only moderators load the queue, so everyone else starts out "not loading" (no state change needed in the effect).
  const [loading, setLoading] = useState(isModerator);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isModerator) return;
    let active = true;

    async function loadQueue() {
      try {
        setLoading(true);
        setQueueMessage(null);
        const payload = await listReports({ status: status || undefined, page, pageSize: REPORT_PAGE_SIZE });
        if (!active) return;
        setReports(payload.items);
        setPagination(payload.pagination);
        // The last page may vanish after a status update; step back to the new last page.
        const clamped = clampPage(page, payload.pagination.totalPages);
        if (clamped !== page) setQueue((q) => ({ ...q, page: clamped }));
      } catch (err) {
        if (active) setQueueMessage(errorMessage(err, "Failed to load report queue."));
      } finally {
        if (active) setLoading(false);
      }
    }

    loadQueue();
    return () => {
      active = false;
    };
  }, [status, page, reloadKey, isModerator]);

  async function submitReport() {
    if (!vehicleId.trim() || !isValidReportReason(reason)) {
      setSubmitMessage("Enter the vehicle ID and a reason of at least 5 characters. Tip: you can also report from a vehicle's page.");
      return;
    }
    try {
      await createReport({ vehicleId: vehicleId.trim(), reason: reason.trim() });
      setSubmitMessage("Report submitted.");
      setVehicleId("");
      setReason("");
    } catch (err) {
      setSubmitMessage(errorMessage(err, "Failed to submit report."));
    }
  }

  async function updateStatus(reportId: string, nextStatus: "REVIEWING" | "RESOLVED" | "REJECTED") {
    try {
      await updateReportStatus(reportId, nextStatus);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setQueueMessage(errorMessage(err, "Failed to update report."));
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <View style={styles.screenCard}>
        <Text style={styles.sectionTitle}>Submit Report</Text>
        <TextInput value={vehicleId} onChangeText={setVehicleId} placeholder="Vehicle ID" autoCapitalize="none" style={styles.input} placeholderTextColor={palette.muted} />
        <TextInput value={reason} onChangeText={setReason} placeholder="Explain the issue (at least 5 characters)" style={[styles.input, styles.textArea]} multiline maxLength={2000} placeholderTextColor={palette.muted} />
        <Pressable accessibilityRole="button" hitSlop={HIT_SLOP_BUTTON} onPress={submitReport} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Submit Report</Text></Pressable>
        {submitMessage ? <Text style={styles.sectionMeta}>{submitMessage}</Text> : null}
      </View>

      {isModerator ? (
        <View style={styles.screenCard}>
          <Text style={styles.sectionTitle}>Moderator Queue</Text>
          <View style={styles.modeRow}>
            {REPORT_STATUS_FILTERS.map((f) => (
              <TabButton key={f.value || "all"} active={status === f.value} label={f.label} onPress={() => setQueue((q) => changeStatus(q, f.value))} />
            ))}
          </View>
          {loading ? <ActivityIndicator color={palette.primary} /> : null}
          {queueMessage ? <Text style={styles.errorText}>{queueMessage}</Text> : null}
          {reports.map((report) => (
            <View key={report.id} style={styles.listCard}>
              <Text style={styles.cardTitle}>{report.vehicle.manufacturer} {report.vehicle.model}</Text>
              <Text style={styles.cardMeta}>Status: {report.status}</Text>
              <Text style={styles.cardMeta}>Reported by: {reporterLabel(report.createdBy)}</Text>
              <Text style={styles.bodyText}>{report.reason}</Text>
              <Pressable accessibilityRole="link" hitSlop={HIT_SLOP_LINK} onPress={() => router.push({ pathname: "/vehicles/[id]", params: { id: report.vehicle.id } })}>
                <Text style={styles.linkText}>Open vehicle</Text>
              </Pressable>
              {/* Mirror server workflow: PENDING -> REVIEWING -> RESOLVED | REJECTED. */}
              <View style={styles.actionRow}>
                {report.status === "PENDING" ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Review report" hitSlop={HIT_SLOP_BUTTON} onPress={() => updateStatus(report.id, "REVIEWING")} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Review</Text></Pressable>
                ) : null}
                {report.status === "REVIEWING" ? (
                  <>
                    <Pressable accessibilityRole="button" accessibilityLabel="Resolve report" hitSlop={HIT_SLOP_BUTTON} onPress={() => updateStatus(report.id, "RESOLVED")} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Resolve</Text></Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel="Reject report" hitSlop={HIT_SLOP_BUTTON} onPress={() => updateStatus(report.id, "REJECTED")} style={styles.dangerButton}><Text style={styles.primaryButtonText}>Reject</Text></Pressable>
                  </>
                ) : null}
              </View>
            </View>
          ))}
          {pagination ? (
            <View style={styles.paginationRow}>
              <SecondaryButton label="Prev" onPress={() => setQueue((q) => goToPage(q, q.page - 1, pagination.totalPages))} disabled={loading || !canGoPrev(pagination.page)} />
              <Text style={styles.sectionMeta}>Page {pagination.page} of {pagination.totalPages || 1}</Text>
              <SecondaryButton label="Next" onPress={() => setQueue((q) => goToPage(q, q.page + 1, pagination.totalPages))} disabled={loading || !canGoNext(pagination.page, pagination.totalPages)} />
            </View>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}
