import { AppState, Platform } from "react-native";
import { createClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const isSyncConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSyncConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        storage: AsyncStorage,
        autoRefreshToken: true,
        detectSessionInUrl: Platform.OS === "web",
      },
    })
  : null;

if (supabase && Platform.OS !== "web" && typeof AppState?.addEventListener === "function") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      void supabase.auth.startAutoRefresh();
    } else {
      void supabase.auth.stopAutoRefresh();
    }
  });
}

export function getSupabase() {
  if (!isSyncConfigured) {
    throw new Error(
      "Supabase is not configured: EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY are missing"
    );
  }
  return supabase!;
}

export function getConfigDiagnostics() {
  return {
    hasEnvUrl: Boolean(supabaseUrl),
    hasEnvKey: Boolean(supabaseAnonKey),
    resolvedUrl: supabaseUrl,
    resolvedKey: supabaseAnonKey ? "***" : null,
    isConfigured: isSyncConfigured,
  };
}
