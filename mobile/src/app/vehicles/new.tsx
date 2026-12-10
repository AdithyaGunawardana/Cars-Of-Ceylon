import { Text, View } from "react-native";
import { useRouter } from "expo-router";
import { createVehicle } from "@/lib/api";
import { emptyVehicleFields } from "@/lib/vehicle-form";
import { styles } from "@/lib/theme";
import { KeyboardScroll } from "@/components/ui";
import { VehicleForm } from "@/components/vehicle-form";

export default function NewVehicleScreen() {
  const router = useRouter();

  return (
    <KeyboardScroll contentContainerStyle={styles.scroll}>
      <View style={styles.screenCard}>
        <Text style={styles.kicker}>New record</Text>
        <Text style={styles.sectionTitle}>Add a vehicle</Text>
        <VehicleForm
          initial={emptyVehicleFields}
          submitLabel="Create vehicle"
          showVisibility
          onSubmit={async (input) => {
            const { vehicle } = await createVehicle(input);
            // Replace so Back from the new record returns to the list, not this form.
            router.replace({ pathname: "/vehicles/[id]", params: { id: vehicle.id } });
          }}
        />
      </View>
    </KeyboardScroll>
  );
}
