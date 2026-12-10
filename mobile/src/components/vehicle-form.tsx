import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import type { VehicleInput } from "@/lib/api";
import { splitApiFieldErrors } from "@/lib/field-errors";
import { buildVehicleInput, emptyVehicleFields, type VehicleFormFields } from "@/lib/vehicle-form";
import { palette, styles } from "@/lib/theme";
import { BODY_TYPES, FUEL_TYPES, TRANSMISSIONS } from "@/lib/types";
import { ChoiceRow, Notice, PrimaryButton, TabButton } from "@/components/ui";

const FIELD_KEYS = Object.keys(emptyVehicleFields) as (keyof VehicleFormFields)[];

type Props = {
  initial: VehicleFormFields;
  submitLabel: string;
  onSubmit: (input: VehicleInput) => Promise<void>;
  // Create mode only: show the Public/Private choice and send it with the payload.
  showVisibility?: boolean;
};

// Shared by "Add vehicle" and "Edit vehicle": identity fields plus the structured attributes the web form has.
export function VehicleForm({ initial, submitLabel, onSubmit, showVisibility = false }: Props) {
  const [fields, setFields] = useState<VehicleFormFields>(initial);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof VehicleFormFields, string>>>({});
  const [saving, setSaving] = useState(false);
  const [visibility, setVisibility] = useState<"PUBLIC" | "PRIVATE">("PUBLIC");

  const set = (key: keyof VehicleFormFields) => (value: string) => {
    setFields((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => (current[key] ? { ...current, [key]: undefined } : current));
  };

  async function submit() {
    const built = buildVehicleInput(fields, showVisibility ? visibility : undefined);
    setFieldErrors({});
    if (!built.ok) {
      setError(built.error);
      return;
    }
    try {
      setSaving(true);
      setError(null);
      await onSubmit(built.value);
    } catch (err) {
      const split = splitApiFieldErrors(err, FIELD_KEYS, "Could not save the vehicle.");
      setFieldErrors(split.fields);
      setError(split.general);
    } finally {
      setSaving(false);
    }
  }

  const input = (key: keyof VehicleFormFields, placeholder: string, extra: object = {}) => (
    <View style={{ gap: 4 }}>
      <TextInput
        value={fields[key]}
        onChangeText={set(key)}
        placeholder={placeholder}
        placeholderTextColor={palette.muted}
        style={styles.input}
        accessibilityLabel={placeholder}
        {...extra}
      />
      <Notice text={fieldErrors[key] ?? null} tone="error" />
    </View>
  );

  return (
    <View style={{ gap: 12 }}>
      {input("uniqueIdentifier", "Unique ID (e.g. chassis or registry number)", { autoCapitalize: "characters" })}
      {input("licensePlate", "License plate (optional)", { autoCapitalize: "characters" })}
      {input("manufacturer", "Manufacturer")}
      {input("model", "Model")}
      {input("year", "Year", { keyboardType: "number-pad" })}
      <View style={{ gap: 4 }}>
        <TextInput
        value={fields.description}
        onChangeText={set("description")}
        placeholder="Description (optional)"
        placeholderTextColor={palette.muted}
        style={[styles.input, styles.textArea]}
        multiline
        />
        <Notice text={fieldErrors.description ?? null} tone="error" />
      </View>

      <Text style={styles.sectionTitle}>Details</Text>
      {input("color", "Colour")}
      <Text style={styles.sectionMeta}>Fuel</Text>
      <ChoiceRow options={FUEL_TYPES} value={fields.fuelType} onChange={set("fuelType")} clearable />
      <Notice text={fieldErrors.fuelType ?? null} tone="error" />
      <Text style={styles.sectionMeta}>Transmission</Text>
      <ChoiceRow options={TRANSMISSIONS} value={fields.transmission} onChange={set("transmission")} clearable />
      <Notice text={fieldErrors.transmission ?? null} tone="error" />
      <Text style={styles.sectionMeta}>Body type</Text>
      <ChoiceRow options={BODY_TYPES} value={fields.bodyType} onChange={set("bodyType")} clearable />
      <Notice text={fieldErrors.bodyType ?? null} tone="error" />
      {input("engineCc", "Engine size (cc)", { keyboardType: "number-pad" })}
      {input("odometerKm", "Odometer (km)", { keyboardType: "number-pad" })}

      {showVisibility ? (
        <>
          <Text style={styles.sectionMeta}>Visibility</Text>
          <View style={styles.modeRow}>
            <TabButton active={visibility === "PUBLIC"} label="Public" onPress={() => setVisibility("PUBLIC")} />
            <TabButton active={visibility === "PRIVATE"} label="Private" onPress={() => setVisibility("PRIVATE")} />
          </View>
        </>
      ) : null}

      <Notice text={error} tone="error" />
      <PrimaryButton label={saving ? "Saving..." : submitLabel} onPress={submit} disabled={saving} />
    </View>
  );
}
