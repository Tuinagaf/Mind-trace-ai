"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { User, UserRole } from "@/types";
import { apiClient, ApiError } from "@/lib/apiClient";
import { COPY_VI } from "../../../../shared/copy/vi";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface AuthActionResult {
  ok: boolean;
  message?: string;
}

interface AuthContextType {
  user: User | null;
  accessToken: string | null;
  status: AuthStatus;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<AuthActionResult>;
  register: (email: string, fullName: string, password: string) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  setRole: (role: UserRole) => void;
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

  useEffect(() => {
    let isMounted = true;
    async function checkSession() {
      try {
        const me = await apiClient.get<any>("/auth/me");
        if (isMounted) {
          setUser(mapApiUser(me));
          setStatus("authenticated");
        }
      } catch {
        if (isMounted) {
          setUser(null);
          setAccessToken(null);
          setStatus("unauthenticated");
        }
      }
    }
    checkSession();
    return () => {
      isMounted = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<AuthActionResult> => {
    setIsSubmitting(true);
    try {
      const res = await apiClient.post<{ access_token: string; user: any }>("/auth/login", {
        email,
        password,
      });
      setAccessToken(res.access_token);
      setUser(mapApiUser(res.user));
      setStatus("authenticated");
      return { ok: true };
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
    try {
      await apiClient.post("/auth/logout", undefined, { accessToken });
    } catch {
      // Bỏ qua lỗi mạng/token hết hạn khi đăng xuất
    } finally {
      setUser(null);
      setAccessToken(null);
      setStatus("unauthenticated");
    }
  }, [accessToken]);

  const setRole = useCallback((role: UserRole) => {
    setUser((prev) => (prev ? { ...prev, role } : null));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        status,
        isAuthenticated: status === "authenticated",
        isLoading: status === "loading" || isSubmitting,
        login,
        register,
        logout,
        setRole,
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
