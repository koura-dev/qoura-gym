import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { PropsWithChildren } from "react";
import { AppState, View } from "react-native";
import { AuthScreen } from "@/auth/AuthScreen";
import { isSyncConfigured, supabase } from "@/sync/supabase";

// Remembered so a signed-in gym can keep working offline after the token expires.
const accountKey = "qoura.account";
// The first account on a device takes over the data that was there before accounts.
const firstOwnerKey = "qoura.firstOwner";

export interface Account {
  id: string;
  email: string;
  usesOriginalFile: boolean;
}

interface AuthContextValue {
  account: Account | null;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  account: null,
  signOut: async () => {},
  deleteAccount: async () => {},
});

export const useAuth = () => useContext(AuthContext);

async function rememberAccount(id: string, email: string): Promise<Account> {
  let firstOwner = await AsyncStorage.getItem(firstOwnerKey);
  if (!firstOwner) {
    firstOwner = id;
    await AsyncStorage.setItem(firstOwnerKey, id);
  }
  const account = { id, email, usesOriginalFile: firstOwner === id };
  await AsyncStorage.setItem(accountKey, JSON.stringify(account));
  return account;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(!isSyncConfigured);

  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let active = true;

    void AsyncStorage.getItem(accountKey)
      .then((raw) => {
        if (active && raw) setAccount(JSON.parse(raw) as Account);
      })
      .catch((error) => console.warn("Could not read the saved account.", error))
      .finally(() => {
        if (active) setReady(true);
      });

    const { data } = client.auth.onAuthStateChange((event, session) => {
      // Supabase calls must not run inside this callback, so defer the work.
      setTimeout(() => {
        if (!active) return;
        if (session?.user) {
          void rememberAccount(session.user.id, session.user.email ?? "").then((next) => {
            if (active) setAccount(next);
          });
        } else if (event === "SIGNED_OUT") {
          void AsyncStorage.removeItem(accountKey);
          setAccount(null);
        }
      }, 0);
    });

    client.auth.startAutoRefresh();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") client.auth.startAutoRefresh();
      else client.auth.stopAutoRefresh();
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
      appState.remove();
    };
  }, []);

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut({ scope: "local" });
    await AsyncStorage.removeItem(accountKey);
    setAccount(null);
  }, []);

  const deleteAccount = useCallback(async () => {
    if (!supabase) return;
    const { error } = await supabase.rpc("delete_my_account");
    if (error) throw error;
    await signOut();
  }, [signOut]);

  const value = useMemo(() => ({ account, signOut, deleteAccount }), [account, signOut, deleteAccount]);

  let content = children;
  if (!ready) content = <View style={{ flex: 1, backgroundColor: "#050B1A" }} />;
  else if (isSyncConfigured && !account) content = <AuthScreen />;

  return <AuthContext.Provider value={value}>{content}</AuthContext.Provider>;
}
