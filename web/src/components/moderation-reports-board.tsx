"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

type ReportStatus = "PENDING" | "REVIEWING" | "RESOLVED" | "REJECTED";

type ReportItem = {
  id: string;
  reason: string;
  status: ReportStatus;
  createdAt: string | Date;
  vehicle: {
    id: string;
    uniqueIdentifier: string;
    manufacturer: string;
    model: string;
    year: number;
  };
  createdBy: {
    id: string;
    name: string | null;
  };
  moderatedBy: {
    id: string;
    name: string | null;
  } | null;
  moderatedAt: string | Date | null;
};

type Props = {
  reports: ReportItem[];
};

export function ModerationReportsBoard({ reports }: Props) {
  const router = useRouter();
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleStatusChange(reportId: string, status: Exclude<ReportStatus, "PENDING">) {
    setError(null);
    setUpdatingId(reportId);

    const response = await fetch(`/api/reports/${reportId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      setError(payload?.error ?? "Failed to update report status.");
      setUpdatingId(null);
      return;
    }

    setUpdatingId(null);
    // Refresh server-rendered report queue after status updates.
    router.refresh();
  }

  return (
    <section className="rounded-[1.5rem] bg-white p-6 shadow-[0_20px_50px_rgba(27,28,21,0.06)] ring-1 ring-outline-variant/70">
      <h2 className="font-serif text-xl text-primary">Report Queue</h2>
      <p className="mt-2 text-sm text-on-surface-variant">Review and transition moderation reports.</p>

      {error ? <p role="alert" className="mt-3 rounded-full bg-tertiary-surface px-3 py-2 text-sm text-tertiary ring-1 ring-outline-variant/70">{error}</p> : null}

      <div className="mt-4 space-y-3">
        {reports.length === 0 ? <p className="text-sm text-on-surface-variant">No reports found for this filter.</p> : null}

        {reports.map((report) => (
          <article key={report.id} className="rounded-2xl bg-surface-low p-4 ring-1 ring-outline-variant/70">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-primary">
                  {report.vehicle.manufacturer} {report.vehicle.model} ({report.vehicle.year})
                </p>
                <p className="text-xs text-muted">UID: {report.vehicle.uniqueIdentifier}</p>
              </div>
              <span className="rounded-full bg-white px-3 py-1 text-xs text-secondary ring-1 ring-outline-variant/70">{report.status}</span>
            </div>

            <p className="mt-3 text-sm text-primary">{report.reason}</p>
            <p className="mt-2 text-xs text-muted">
              Reported by {report.createdBy.name ?? "Unknown"} • {new Date(report.createdAt).toLocaleString()}
            </p>
            <p className="text-xs text-muted">Last moderated by {report.moderatedBy?.name ?? "Not yet moderated"}{report.moderatedAt ? ` • ${new Date(report.moderatedAt).toLocaleString()}` : ""}</p>

            <div className="mt-3 flex flex-wrap gap-2">
              {/* Mirror server workflow: PENDING -> REVIEWING -> RESOLVED | REJECTED. */}
              <button
                type="button"
                disabled={updatingId === report.id || report.status !== "PENDING"}
                onClick={() => handleStatusChange(report.id, "REVIEWING")}
                className="rounded-full border border-outline-variant px-3 py-1.5 text-xs font-semibold text-primary hover:bg-white disabled:opacity-60"
              >
                {report.status === "PENDING" ? "Mark Reviewing" : "Reviewing"}
              </button>
              <button
                type="button"
                disabled={updatingId === report.id || report.status !== "REVIEWING"}
                onClick={() => handleStatusChange(report.id, "RESOLVED")}
                className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-surface hover:bg-primary-container disabled:opacity-60"
                aria-label={`Resolve report for ${report.vehicle.manufacturer} ${report.vehicle.model}`}
              >
                Resolve
              </button>
              <button
                type="button"
                disabled={updatingId === report.id || report.status !== "REVIEWING"}
                onClick={() => handleStatusChange(report.id, "REJECTED")}
                className="rounded-full border border-tertiary/40 px-3 py-1.5 text-xs font-semibold text-tertiary hover:bg-tertiary-surface disabled:opacity-60"
                aria-label={`Reject report for ${report.vehicle.manufacturer} ${report.vehicle.model}`}
              >
                Reject
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
