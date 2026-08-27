import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { SESSION_TOKEN_KEY, USER_INFO_KEY } from "@/constants/oauth";

export type User = {
  id: number;
  openId: string;
  name: string | null;
  email: string | null;
  loginMethod: string | null;
  lastSignedIn: Date;
};

function parseUserInfo(value: string): User | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return null;
    const candidate = parsed as Partial<User>;
    if (typeof candidate.id !== "number" || typeof candidate.openId !== "string") return null;
    const lastSignedIn = new Date(candidate.lastSignedIn as string | Date);
    if (Number.isNaN(lastSignedIn.getTime())) return null;
    return {
      id: candidate.id,
      openId: candidate.openId,
      name: typeof candidate.name === "string" ? candidate.name : null,
      email: typeof candidate.email === "string" ? candidate.email : null,
      loginMethod: typeof candidate.loginMethod === "string" ? candidate.loginMethod : null,
      lastSignedIn,
    };
  } catch {
    return null;
  }
}

export async function getSessionToken(): Promise<string | null> {
  if (Platform.OS === "web") return null;
  try {
    return await SecureStore.getItemAsync(SESSION_TOKEN_KEY);
  } catch (error) {
    console.error("[Auth] Failed to get session token", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}

export async function setSessionToken(token: string): Promise<void> {
  if (Platform.OS === "web") return;
  if (!token.trim()) throw new Error("Cannot store an empty session token");
  await SecureStore.setItemAsync(SESSION_TOKEN_KEY, token);
}

export async function removeSessionToken(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await SecureStore.deleteItemAsync(SESSION_TOKEN_KEY);
  } catch (error) {
    console.error("[Auth] Failed to remove session token", error instanceof Error ? error.message : "unknown error");
  }
}

export async function getUserInfo(): Promise<User | null> {
  try {
    const info = Platform.OS === "web"
      ? window.localStorage.getItem(USER_INFO_KEY)
      : await SecureStore.getItemAsync(USER_INFO_KEY);
    if (!info) return null;
    const user = parseUserInfo(info);
    if (!user) await clearUserInfo();
    return user;
  } catch (error) {
    console.error("[Auth] Failed to get user info", error instanceof Error ? error.message : "unknown error");
    return null;
  }
}

export async function setUserInfo(user: User): Promise<void> {
  try {
    const serialized = JSON.stringify({ ...user, lastSignedIn: user.lastSignedIn.toISOString() });
    if (Platform.OS === "web") {
      window.localStorage.setItem(USER_INFO_KEY, serialized);
    } else {
      await SecureStore.setItemAsync(USER_INFO_KEY, serialized);
    }
  } catch (error) {
    console.error("[Auth] Failed to set user info", error instanceof Error ? error.message : "unknown error");
  }
}

export async function clearUserInfo(): Promise<void> {
  try {
    if (Platform.OS === "web") {
      window.localStorage.removeItem(USER_INFO_KEY);
    } else {
      await SecureStore.deleteItemAsync(USER_INFO_KEY);
    }
  } catch (error) {
    console.error("[Auth] Failed to clear user info", error instanceof Error ? error.message : "unknown error");
  }
}
