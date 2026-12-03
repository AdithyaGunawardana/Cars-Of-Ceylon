import type { VehicleAttributes } from "./types";

export function labelForOption(value: string) {
  return value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ");
}

export const ATTRIBUTE_LABELS: Record<keyof VehicleAttributes, string> = {
  color: "Colour",
  fuelType: "Fuel",
  transmission: "Transmission",
  bodyType: "Body type",
  engineCc: "Engine (cc)",
  odometerKm: "Odometer (km)",
};

const ENUM_ATTRIBUTES = new Set(["fuelType", "transmission", "bodyType"]);

// Label/value pairs for the attributes that are set, in a stable order.
export function attributeRows(attributes: VehicleAttributes | null | undefined): { label: string; value: string }[] {
  if (!attributes) return [];
  const order = Object.keys(ATTRIBUTE_LABELS) as (keyof VehicleAttributes)[];
  return order.flatMap((key) => {
    const raw = attributes[key];
    if (raw === undefined || raw === null || raw === "") return [];
    const value = ENUM_ATTRIBUTES.has(key) ? labelForOption(String(raw)) : typeof raw === "number" ? raw.toLocaleString("en-US") : String(raw);
    return [{ label: ATTRIBUTE_LABELS[key], value }];
  });
}

export function formatDate(iso: string | null | undefined) {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

// Mirrors web httpUrlSchema (trim, zod .url() = WHATWG URL parse, max 500, must start with http:// or https://).
// Hand-rolled instead of the global URL because Hermes/React Native URL support is incomplete.
// Known differences: percent-encoded hosts (web decodes them) are rejected here.
export const HTTP_URL_MAX = 500;

export function isHttpUrl(value: string) {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > HTTP_URL_MAX) return false;
  // Refine in web requires the literal "://" right after the scheme.
  if (!/^https?:\/\//i.test(trimmed)) return false;
  // The URL parser drops tabs and newlines anywhere, and skips extra slashes after the scheme.
  const rest = trimmed.replace(/[\t\n\r]/g, "").replace(/^https?:[/\\]*/i, "");
  const authority = rest.split(/[/\\?#]/, 1)[0];
  const hostPort = authority.slice(authority.lastIndexOf("@") + 1);
  let host = hostPort;
  let port = "";
  if (hostPort.startsWith("[")) {
    const end = hostPort.indexOf("]");
    if (end < 0) return false;
    host = hostPort.slice(0, end + 1);
    const after = hostPort.slice(end + 1);
    if (after && !after.startsWith(":")) return false;
    port = after.slice(1);
    if (!/^\[[0-9a-f:.]+\]$/i.test(host) || !host.includes(":")) return false;
  } else {
    const colon = hostPort.indexOf(":");
    if (colon >= 0) {
      host = hostPort.slice(0, colon);
      port = hostPort.slice(colon + 1);
    }
    if (host.length === 0 || /[\u0000-\u0020\u007f<>^|%:@[\]]/.test(host)) return false;
  }
  if (port && (!/^\d+$/.test(port) || Number(port) > 65535)) return false;
  return true;
}
