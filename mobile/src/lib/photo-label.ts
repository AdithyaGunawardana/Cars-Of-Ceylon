type PhotoLabelInput = {
  caption?: string | null;
  vehicle?: { manufacturer?: string | null; model?: string | null } | null;
};

/** Accessibility label for a vehicle photo: caption, else vehicle name, else a generic fallback. */
export function photoAccessibilityLabel({ caption, vehicle }: PhotoLabelInput): string {
  const text = caption?.trim();
  if (text) return text;
  const name = [vehicle?.manufacturer, vehicle?.model]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  return name ? `Photo of ${name}` : "Vehicle photo";
}
