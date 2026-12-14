import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import {
  api,
  clearTokens,
  getAccessToken,
  getClientPlatform,
  getRefreshToken,
  saveTokens,
} from "@/api/client";
import { appQueryClient } from "@/api/queryClient";

export type MobileSpace = "user" | "expert";

export interface MobileUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  avatarUrl?: string | null;
  bio?: string | null;
  isProfessional: boolean;
}

interface AuthContextValue {
  user: MobileUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  activeSpace: MobileSpace;
  needsOnboarding: boolean;
  showTour: boolean;
  setSpace: (space: MobileSpace) => void;
  login: (email: string, password: string) => Promise<void>;
  register: (fullName: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  completeOnboarding: () => Promise<void>;
  startTour: () => void;
  completeTour: () => Promise<void>;
}

const TOUR_KEY_PREFIX = "mindtrace_tour_seen_";
const ONBOARDING_KEY_PREFIX = "mindtrace_onboarding_done_";

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeUser(raw: any): MobileUser {
  const role = String(raw?.role || "USER").toLowerCase();
  return {
    id: String(raw?.id || ""),
    email: String(raw?.email || ""),
    fullName: String(raw?.full_name || raw?.fullName || "Bạn"),
    role,
    avatarUrl: raw?.avatar_url || raw?.profile?.avatar_url || null,
    bio: raw?.bio || raw?.profile?.bio || null,
    isProfessional: role === "professional",
  };
}

async function registerPushTokenBestEffort() {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    let finalStatus = status;
    if (status !== "granted") {
      const req = await Notifications.requestPermissionsAsync();
      finalStatus = req.status;
    }
    if (finalStatus !== "granted") return;
    const tokenResp = await Notifications.getExpoPushTokenAsync().catch(() => null);
    if (tokenResp?.data) {
      await api.post("/devices/register", {
        platform: getClientPlatform(),
        push_token: tokenResp.data,
        app_version: "1.0.0",
      });
    }
  } catch {
    // Ignore in Expo Go / simulators without push capability
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MobileUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeSpace, setActiveSpace] = useState<MobileSpace>("user");
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [showTour, setShowTour] = useState(false);

  const checkTourFlag = useCallback(async (uid: string) => {
    const seen = await AsyncStorage.getItem(`${TOUR_KEY_PREFIX}${uid}`);
    if (!seen) {
      setShowTour(true);
    }
  }, []);

  const refreshMe = useCallback(async () => {
    const token = await getAccessToken();
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    try {
      const raw = await api.get<any>("/auth/me");
      const normalized = normalizeUser(raw);
      setUser(normalized);
      const onboarded = await AsyncStorage.getItem(`${ONBOARDING_KEY_PREFIX}${normalized.id}`);
      if (onboarded === "pending") {
        setNeedsOnboarding(true);
      }
      void registerPushTokenBestEffort();
    } catch {
      await clearTokens();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.post<any>(
        "/auth/login",
        { email: email.trim().toLowerCase(), password },
        { skipAuth: true }
      );
      if (!res?.access_token) {
        throw new Error("Không nhận được token xác thực từ máy chủ.");
      }
      appQueryClient.clear();
      await saveTokens(res.access_token, res.refresh_token);
      const rawMe = await api.get<any>("/auth/me");
      const normalized = normalizeUser(rawMe);
      setUser(normalized);
      setActiveSpace("user");
      setNeedsOnboarding(false);
      await checkTourFlag(normalized.id);
      void registerPushTokenBestEffort();
    },
    [checkTourFlag]
  );

  const register = useCallback(async (fullName: string, email: string, password: string) => {
    const res = await api.post<any>(
      "/auth/register",
      {
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
      },
      { skipAuth: true }
    );
    if (!res?.access_token) {
      // Fallback login if register didn't return token directly
      const loginRes = await api.post<any>(
        "/auth/login",
        { email: email.trim().toLowerCase(), password },
        { skipAuth: true }
      );
      appQueryClient.clear();
      await saveTokens(loginRes.access_token, loginRes.refresh_token);
    } else {
      appQueryClient.clear();
      await saveTokens(res.access_token, res.refresh_token);
    }
    const rawMe = await api.get<any>("/auth/me");
    const normalized = normalizeUser(rawMe);
    // Auto-enable default consents for brand-new users so AI & features work immediately
    // (users can toggle any of them off anytime in Profile -> Settings)
    await Promise.allSettled([
      api.put("/me/consents", {
        ai_sharing: { accepted: true },
        analytics: { accepted: true },
      }),
      api.put("/me/consents/personal_mood_view", { granted: true }),
      api.put("/me/consents/ai_deep_questions", { granted: true }),
      api.put("/me/consents/anonymous_analytics", { granted: true }),
      api.put("/me/consents/community_profile_public", { granted: true }),
    ]);
    await AsyncStorage.setItem(`${ONBOARDING_KEY_PREFIX}${normalized.id}`, "pending");
    setUser(normalized);
    setActiveSpace("user");
    setNeedsOnboarding(true);
    void registerPushTokenBestEffort();
  }, []);

  const completeOnboarding = useCallback(async () => {
    if (user?.id) {
      await AsyncStorage.setItem(`${ONBOARDING_KEY_PREFIX}${user.id}`, "done");
      setNeedsOnboarding(false);
      const seen = await AsyncStorage.getItem(`${TOUR_KEY_PREFIX}${user.id}`);
      if (!seen) {
        setShowTour(true);
      }
    } else {
      setNeedsOnboarding(false);
    }
  }, [user?.id]);

  const startTour = useCallback(() => {
    setShowTour(true);
  }, []);

  const completeTour = useCallback(async () => {
    setShowTour(false);
    if (user?.id) {
      await AsyncStorage.setItem(`${TOUR_KEY_PREFIX}${user.id}`, "1");
    }
  }, [user?.id]);

  const logout = useCallback(async () => {
    try {
      const rt = await getRefreshToken();
      if (rt) {
        await api.post("/auth/logout", { refresh_token: rt });
      }
    } catch {
      // ignore
    } finally {
      appQueryClient.clear();
      await clearTokens();
      setUser(null);
      setActiveSpace("user");
      setNeedsOnboarding(false);
      setShowTour(false);
    }
  }, []);

  const setSpace = useCallback(
    (space: MobileSpace) => {
      if (space === "expert" && !user?.isProfessional) return;
      setActiveSpace(space);
    },
    [user?.isProfessional]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      activeSpace,
      needsOnboarding,
      showTour,
      setSpace,
      login,
      register,
      logout,
      refreshMe,
      completeOnboarding,
      startTour,
      completeTour,
    }),
    [
      user,
      isLoading,
      activeSpace,
      needsOnboarding,
      showTour,
      setSpace,
      login,
      register,
      logout,
      refreshMe,
      completeOnboarding,
      startTour,
      completeTour,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
