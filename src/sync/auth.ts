import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase, isSyncConfigured } from "@/sync/supabase";

const SESSION_KEY = "qoura.session";
const GYM_ID_KEY = "qoura.gymId";

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
  email: string;
  expiresAt: number;
}

export interface GymIdentity {
  gymId: string;
  role: string;
  fullName: string;
}

function isSessionValid(session: AuthSession | null): boolean {
  if (!session) return false;
  return Date.now() < session.expiresAt - 60000; // 1 minute buffer
}

export async function getSession(): Promise<AuthSession | null> {
  if (!isSyncConfigured) return null;

  // First check cached session
  try {
    const cached = await AsyncStorage.getItem(SESSION_KEY);
    if (cached) {
      const session = JSON.parse(cached) as AuthSession;
      if (isSessionValid(session)) {
        return session;
      }
    }
  } catch {
    // Ignore cache errors
  }

  // Try to refresh from Supabase
  const { data } = await supabase!.auth.getSession();
  if (data.session) {
    const session: AuthSession = {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      userId: data.session.user.id,
      email: data.session.user.email ?? "",
      expiresAt: data.session.expires_at ? data.session.expires_at * 1000 : Date.now() + 3600000,
    };
    await cacheSession(session);
    return session;
  }

  return null;
}

export async function cacheSession(session: AuthSession): Promise<void> {
  try {
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore cache errors
  }
}

export async function getGymId(): Promise<string | null> {
  try {
    const gymId = await AsyncStorage.getItem(GYM_ID_KEY);
    return gymId;
  } catch {
    return null;
  }
}

export async function setGymId(gymId: string): Promise<void> {
  try {
    await AsyncStorage.setItem(GYM_ID_KEY, gymId);
  } catch {
    // Ignore cache errors
  }
}

export async function getGymIdentity(): Promise<GymIdentity | null> {
  const gymId = await getGymId();
  if (!gymId) return null;

  // Could fetch additional details from Supabase if needed
  return { gymId, role: "owner", fullName: "" };
}

export async function checkUserHasGym(userId: string): Promise<string | null> {
  // Check if user already has a staff record
  const { data: staff, error: staffError } = await supabase!
    .from("staff")
    .select("id, gym_id, role, full_name")
    .eq("id", userId)
    .single();

  if (!staffError && staff) {
    // User has a gym, cache it
    await setGymId(staff.gym_id);
    return staff.gym_id;
  }

  return null;
}

export async function createGymForUser(userId: string, gymName: string): Promise<string> {
  const trimmedName = gymName.trim();
  if (!trimmedName) {
    throw new Error("gymNameRequired");
  }

  const { data: gymId, error: gymError } = await supabase!.rpc("create_gym", {
    gym_name: trimmedName,
  });

  if (gymError || !gymId) {
    console.log("create_gym failed", JSON.stringify(gymError));
    throw new Error("gymCreateError");
  }

  await setGymId(gymId);
  return gymId;
}

export async function ensureGymForUser(userId: string, email: string): Promise<string> {
  // Check if user already has a staff record
  const existingGymId = await checkUserHasGym(userId);
  if (existingGymId) {
    return existingGymId;
  }

  // No gym found - throw error to indicate gym creation is needed
  throw new Error("gymCreationNeeded");
}

export async function signOut(): Promise<void> {
  if (isSyncConfigured) {
    await supabase!.auth.signOut();
  }
  try {
    await AsyncStorage.removeItem(SESSION_KEY);
    await AsyncStorage.removeItem(GYM_ID_KEY);
  } catch {
    // Ignore cache errors
  }
}

export function subscribeToAuthChanges(
  callback: (session: AuthSession | null) => void,
): () => void {
  if (!isSyncConfigured) {
    return () => {};
  }

  const { data } = supabase!.auth.onAuthStateChange(async (event, session) => {
    if (session) {
      const authSession: AuthSession = {
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
        userId: session.user.id,
        email: session.user.email ?? "",
        expiresAt: session.expires_at ? session.expires_at * 1000 : Date.now() + 3600000,
      };
      await cacheSession(authSession);
      callback(authSession);
    } else {
      await signOut();
      callback(null);
    }
  });

  return () => {
    data.subscription.unsubscribe();
  };
}