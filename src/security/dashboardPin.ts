import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const dashboardPinKey = "qoura.dashboard.pin";

export async function isDashboardPinStorageAvailable(): Promise<boolean> {
  if (Platform.OS === "web") {
    return false;
  }
  return SecureStore.isAvailableAsync();
}

export async function hasDashboardPin(): Promise<boolean> {
  if (!(await isDashboardPinStorageAvailable())) {
    throw new Error("Secure PIN storage is unavailable.");
  }
  return (await SecureStore.getItemAsync(dashboardPinKey)) !== null;
}

export async function saveDashboardPin(pin: string): Promise<void> {
  if (!/^\d{4}$/.test(pin)) {
    throw new Error("Dashboard PIN must contain exactly four digits.");
  }
  if (!(await isDashboardPinStorageAvailable())) {
    throw new Error("Secure PIN storage is unavailable.");
  }
  await SecureStore.setItemAsync(dashboardPinKey, pin, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function verifyDashboardPin(pin: string): Promise<boolean> {
  if (!(await isDashboardPinStorageAvailable())) {
    throw new Error("Secure PIN storage is unavailable.");
  }
  const savedPin = await SecureStore.getItemAsync(dashboardPinKey);
  return savedPin !== null && savedPin === pin;
}
