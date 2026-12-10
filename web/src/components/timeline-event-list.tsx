"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { HideContentControl } from "@/components/moderation-actions";
import {
  EVENT_TYPE_OPTIONS,
  dangerButtonClass,
  inputClass,
  isHttpUrl,
  isoToLocalInput,
  localInputToIso,
  primaryButtonClass,
  readApiError,
  secondaryButtonClass,
  textareaClass,
} from "@/lib/client-utils";

export type TimelineEvent = {
  id: string;
  type: string;
  title: string;
  details: string | null;
  sourceUrl: string | null;
  occurredAt: string | null;
  createdAt: string;
  hiddenAt?: string | null;
};

type Props = {
  vehicleId: string;
  events: TimelineEvent[];
  canManage: boolean;
  // Moderators/admins get hide/unhide controls (the API re-checks the role).
  canModerate?: boolean;
};

const typeLabels: Record<string, string> = Object.fromEntries(EVENT_TYPE_OPTIONS.map((o) => [o.value, o.label]));
typeLabels.CREATED = "Created";

// Timeline with inline edit/delete controls for users who can manage the vehicle.
export function TimelineEventList({ vehicleId, events, canManage, canModerate = false }: Props) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);

  async function handleSave(e: FormEvent<HTMLFormElement>, eventId: string) {
    e.preventDefault();
    setError(null);
    setBusyId(eventId);

    const form = new FormData(e.currentTarget);
    const payload = {
      type: String(form.get("type") ?? "NOTE"),
      title: String(form.get("title") ?? "").trim(),
      details: String(form.get("details") ?? "").trim() || null,
      sourceUrl: String(form.get("sourceUrl") ?? "").trim() || null,
      occurredAt: localInputToIso(String(form.get("occurredAt") ?? "")),
    };

    try {
      const response = await fetch(`/api/vehicles/${vehicleId}/events/${eventId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        setError({ id: eventId, message: await readApiError(response, "Failed to update event.") });
        return;
      }
      setEditingId(null);
      router.refresh();
    } catch {
      setError({ id: eventId, message: "Network error. Please try again." });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(eventId: string, title: string) {
    if (!window.confirm(`Delete the event "${title}"? This cannot be undone.`)) return;
    setError(null);
    setBusyId(eventId);

    try {
      const response = await fetch(`/api/vehicles/${vehicleId}/events/${eventId}`, { method: "DELETE" });
      if (!response.ok) {
        setError({ id: eventId, message: await readApiError(response, "Failed to delete event.") });
        return;
      }
      router.refresh();
    } catch {
      setError({ id: eventId, message: "Network error. Please try again." });
    } finally {
      setBusyId(null);
    }
  }

  if (events.length === 0) {
    return <p className="text-sm text-on-surface-variant">No events yet.</p>;
  }

  return (
    <ol className="space-y-3">
      {events.map((event) => {
        const isEditing = editingId === event.id;
        const busy = busyId === event.id;
        const when = event.occurredAt ?? event.createdAt;

        return (
          <li key={event.id} className="rounded-2xl bg-surface-low p-4 ring-1 ring-outline-variant/70">
            {isEditing ? (
              <form onSubmit={(e) => handleSave(e, event.id)} className="grid gap-3">
                <select name="type" defaultValue={event.type} aria-label="Event type" className={inputClass}>
                  {EVENT_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                  {event.type === "CREATED" ? <option value="CREATED">Created</option> : null}
                </select>
                <input
                  name="title"
                  defaultValue={event.title}
                  required
                  minLength={2}
                  maxLength={140}
                  aria-label="Title"
                  className={inputClass}
                />
                <textarea
                  name="details"
                  defaultValue={event.details ?? ""}
                  rows={3}
                  maxLength={5000}
                  aria-label="Details"
                  className={textareaClass}
                />
                <input
                  name="sourceUrl"
                  type="url"
                  maxLength={500}
                  defaultValue={event.sourceUrl ?? ""}
                  placeholder="https://"
                  aria-label="Source URL"
                  className={inputClass}
                />
                <input
                  name="occurredAt"
                  type="datetime-local"
                  defaultValue={isoToLocalInput(event.occurredAt)}
                  aria-label="Occurred at"
                  className={inputClass}
                />
                {error?.id === event.id ? (
                  <p role="alert" className="rounded-full bg-tertiary-surface px-3 py-2 text-xs text-tertiary">
                    {error.message}
                  </p>
                ) : null}
                <div className="flex gap-2">
                  <button type="submit" disabled={busy} className={primaryButtonClass}>
                    {busy ? "Saving..." : "Save"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setEditingId(null);
                      setError(null);
                    }}
                    className={secondaryButtonClass}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-primary">{event.title}</p>
                    <p className="text-xs text-muted">
                      {typeLabels[event.type] ?? event.type} •{" "}
                      <time dateTime={when}>{new Date(when).toLocaleString()}</time>
                      {event.occurredAt ? "" : " (date added)"}
                    </p>
                  </div>
                  {canManage ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(event.id);
                          setError(null);
                        }}
                        className={secondaryButtonClass}
                        aria-label={`Edit event: ${event.title}`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(event.id, event.title)}
                        className={dangerButtonClass}
                        aria-label={`Delete event: ${event.title}`}
                      >
                        {busy ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  ) : null}
                </div>
                {event.hiddenAt ? (
                  <p className="mt-2 w-fit rounded-full bg-warning-surface px-3 py-1 text-xs text-secondary ring-1 ring-outline-variant/70">
                    Hidden from the public
                  </p>
                ) : null}
                <p className="mt-2 text-sm text-on-surface-variant">{event.details ?? "No details provided."}</p>
                {canModerate ? (
                  <div className="mt-2">
                    <HideContentControl targetType="EVENT" targetId={event.id} hidden={Boolean(event.hiddenAt)} />
                  </div>
                ) : null}
                {isHttpUrl(event.sourceUrl) ? (
                  <a
                    href={event.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="mt-2 inline-block text-xs font-semibold text-secondary hover:text-primary"
                  >
                    Source
                  </a>
                ) : null}
                {error?.id === event.id ? (
                  <p role="alert" className="mt-2 text-xs text-tertiary">
                    {error.message}
                  </p>
                ) : null}
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}
