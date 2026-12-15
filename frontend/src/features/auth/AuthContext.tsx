"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { User, UserRole } from "@/types";
import {
  apiClient,
  ApiError,
  AUTH_LOGOUT_EVENT,
  setInMemoryAccessToken,
} from "@/lib/apiClient";
import { clearAppQueryCache } from "@/components/providers/QueryProvider";
import { COPY_VI } from "../../../../shared/copy/vi";
import {
  canShowApplyExpertButton,
  hasAdminRole,
  isApprovedProfessional,
  type ExpertApplicationStatus,
} from "@/components/layout/menuItems";

let explicitLogoutRequested = false;

export function consumeExplicitLogout(): boolean {
  const wasRequested = explicitLogoutRequested;
  explicitLogoutRequested = false;
  return wasRequested;
}

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AuthActionResult {
  ok: boolean;
  message?: string;
  redirectTo?: string;
}

function setInitialSpaceCookie(space: "user" | "expert" | "admin"): void {
  if (typeof document === "undefined") return;
  document.cookie = `mt_space=${space}; Path=/; Max-Age=2592000; SameSite=Lax`;
}

interface AuthContextType {
  user: User | null;
  accessToken: string | null;
  status: AuthStatus;
  isAuthenticated: boolean;
  isLoading: boolean;
  rolesLoaded: boolean;
  adminRoles: string[];
  expertApplicationStatus: ExpertApplicationStatus;
  canApplyAsExpert: boolean;
  login: (email: string, password: string) => Promise<AuthActionResult>;
  register: (email: string, fullName: string, password: string) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  setRole: (role: UserRole) => void;
  updateUserProfile: (patch: { fullName?: string; avatarUrl?: string | null }) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function mapApiUser(apiUser: any): User {
  return {
    id: apiUser.id,
    email: apiUser.email,
    fullName: apiUser.full_name || apiUser.fullName || "Người dùng",
    role: (apiUser.role as UserRole) || "USER",
    avatarUrl: apiUser.avatar_url || apiUser.avatarUrl || undefined,
    isVerified: Boolean(apiUser.is_verified ?? apiUser.isVerified),
    createdAt: apiUser.created_at || apiUser.createdAt || new Date().toISOString(),
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [adminRoles, setAdminRoles] = useState<string[]>([]);
  const [expertApplicationStatus, setExpertApplicationStatus] =
    useState<ExpertApplicationStatus>(null);
  const [rolesLoaded, setRolesLoaded] = useState(false);

  useEffect(() => {
    const handleForcedLogout = () => {
      clearAppQueryCache();
      setInMemoryAccessToken(null);
      setUser(null);
      setAccessToken(null);
      setAdminRoles([]);
      setExpertApplicationStatus(null);
      setRolesLoaded(false);
      setInitialSpaceCookie("user");
      setStatus("unauthenticated");
    };
    window.addEventListener(AUTH_LOGOUT_EVENT, handleForcedLogout);
    return () => {
      window.removeEventListener(AUTH_LOGOUT_EVENT, handleForcedLogout);
    };
  }, []);

  useEffect(() => {
    let isMounted = true;
    const hasSessionHint =
      typeof document !== "undefined" &&
      document.cookie.split(";").some((c) => c.trim().startsWith("session_hint="));
    if (!hasSessionHint) {
      setInMemoryAccessToken(null);
      setUser(null);
      setAccessToken(null);
      setStatus("unauthenticated");
      return () => {
        isMounted = false;
      };
    }
    async function restoreSession() {
      try {
        const refreshPromise = apiClient.post<{ access_token: string }>("/auth/refresh");
        const timeoutPromise = new Promise<never>((_resolve, reject) => {
          setTimeout(() => reject(new Error("refresh_timeout")), 5000);
        });
        const refreshed = await Promise.race([refreshPromise, timeoutPromise]);
        setInMemoryAccessToken(refreshed.access_token);
        const me = await apiClient.get<any>("/auth/me", {
          accessToken: refreshed.access_token,
        });
        if (isMounted) {
          setAccessToken(refreshed.access_token);
          setUser(mapApiUser(me));
          setStatus("authenticated");
        }
      } catch {
        setInMemoryAccessToken(null);
        if (isMounted) {
          setUser(null);
          setAccessToken(null);
          setStatus("unauthenticated");
        }
      }
    }
    restoreSession();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (status !== "authenticated" || !accessToken) {
      setAdminRoles([]);
      setExpertApplicationStatus(null);
      setRolesLoaded(false);
      return () => {
        active = false;
      };
    }

    async function fetchRoleAndApplication() {
      const [rolesRes, appRes] = await Promise.allSettled([
        apiClient.get<Array<{ role: string }>>("/admin/me/roles", { accessToken }),
        apiClient.get<{ status?: ExpertApplicationStatus }>("/professionals/me/application", {
          accessToken,
        }),
      ]);
      if (!active) return;

      if (rolesRes.status === "fulfilled" && Array.isArray(rolesRes.value)) {
        setAdminRoles(rolesRes.value.map((item) => item.role).filter(Boolean));
      } else {
        setAdminRoles([]);
      }

      if (appRes.status === "fulfilled" && appRes.value && appRes.value.status) {
        setExpertApplicationStatus(appRes.value.status);
      } else {
        setExpertApplicationStatus(null);
      }
      setRolesLoaded(true);
    }

    fetchRoleAndApplication();
    return () => {
      active = false;
    };
  }, [status, accessToken]);

  const login = useCallback(async (email: string, password: string): Promise<AuthActionResult> => {
    setIsSubmitting(true);
    try {
      const res = await apiClient.post<{ access_token: string; user: any }>("/auth/login", {
        email,
        password,
      });
      clearAppQueryCache();
      setInMemoryAccessToken(res.access_token);

      const [rolesRes, appRes] = await Promise.allSettled([
        apiClient.get<Array<{ role: string }>>("/admin/me/roles", {
          accessToken: res.access_token,
        }),
        apiClient.get<{ status?: ExpertApplicationStatus }>("/professionals/me/application", {
          accessToken: res.access_token,
        }),
      ]);

      const nextAdminRoles =
        rolesRes.status === "fulfilled" && Array.isArray(rolesRes.value)
          ? rolesRes.value.map((item) => item.role).filter(Boolean)
          : [];
      const nextExpertStatus: ExpertApplicationStatus =
        appRes.status === "fulfilled" && appRes.value && appRes.value.status
          ? appRes.value.status
          : null;

      let redirectTo = "/dashboard";
      if (hasAdminRole(nextAdminRoles)) {
        setInitialSpaceCookie("admin");
        redirectTo = "/admin";
      } else if (isApprovedProfessional(nextExpertStatus, res.user?.role)) {
        setInitialSpaceCookie("expert");
        redirectTo = "/professional";
      } else {
        setInitialSpaceCookie("user");
      }

      setAdminRoles(nextAdminRoles);
      setExpertApplicationStatus(nextExpertStatus);
      setRolesLoaded(true);
      setAccessToken(res.access_token);
      setUser(mapApiUser(res.user));
      setStatus("authenticated");
      return { ok: true, redirectTo };
    } catch (err) {
      if (err instanceof ApiError) {
        return { ok: false, message: err.message || COPY_VI.auth.loginFailed };
      }
      return { ok: false, message: COPY_VI.auth.genericError };
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  const register = useCallback(
    async (email: string, fullName: string, password: string): Promise<AuthActionResult> => {
      setIsSubmitting(true);
      try {
        await apiClient.post("/auth/register", {
          email,
          full_name: fullName,
          password,
        });
        return await login(email, password);
      } catch (err) {
        if (err instanceof ApiError) {
          return { ok: false, message: err.message || COPY_VI.auth.registerFailed };
        }
        return { ok: false, message: COPY_VI.auth.genericError };
      } finally {
        setIsSubmitting(false);
      }
    },
    [login]
  );

  const logout = useCallback(async () => {
    explicitLogoutRequested = true;
    try {
      await apiClient.post("/auth/logout", undefined, { accessToken });
    } catch {
      // Bỏ qua lỗi mạng/token hết hạn khi đăng xuất, vẫn xóa state phía client
    } finally {
      clearAppQueryCache();
      setInMemoryAccessToken(null);
      setUser(null);
      setAccessToken(null);
      setAdminRoles([]);
      setExpertApplicationStatus(null);
      setRolesLoaded(false);
      setInitialSpaceCookie("user");
      setStatus("unauthenticated");
    }
  }, [accessToken]);

  const setRole = useCallback((role: UserRole) => {
    setUser((prev) => (prev ? { ...prev, role } : null));
  }, []);

  const updateUserProfile = useCallback(
    (patch: { fullName?: string; avatarUrl?: string | null }) => {
      setUser((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          fullName: patch.fullName !== undefined ? patch.fullName : prev.fullName,
          avatarUrl:
            patch.avatarUrl !== undefined
              ? patch.avatarUrl || undefined
              : prev.avatarUrl,
        };
      });
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        status,
        isAuthenticated: status === "authenticated",
        isLoading: status === "loading" || isSubmitting,
        rolesLoaded,
        adminRoles,
        expertApplicationStatus,
        canApplyAsExpert: canShowApplyExpertButton(expertApplicationStatus),
        login,
        register,
        logout,
        setRole,
        updateUserProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
