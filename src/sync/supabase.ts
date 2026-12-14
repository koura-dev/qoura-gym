import { AppState, Platform } from "react-native";
import { createClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

const extraUrl = Constants.expoConfig?.extra?.supabaseUrl;
const extraKey = Constants.expoConfig?.extra?.supabaseAnonKey;
const envUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const envKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

const supabaseUrl = extraUrl ?? envUrl;
const supabaseAnonKey = extraKey ?? envKey;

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
    hasEnvUrl: Boolean(envUrl),
    hasEnvKey: Boolean(envKey),
    hasExtraUrl: Boolean(extraUrl),
    hasExtraKey: Boolean(extraKey),
    resolvedUrl: supabaseUrl,
    resolvedKey: supabaseAnonKey ? "***" : null,
    isConfigured: isSyncConfigured,
  };
}