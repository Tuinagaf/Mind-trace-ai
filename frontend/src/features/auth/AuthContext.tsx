"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { User, UserRole } from "@/types";
import { DEMO_USER } from "@/lib/mockData";

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password?: string) => Promise<boolean>;
  register: (email: string, fullName: string, password?: string) => Promise<boolean>;
  logout: () => void;
  setRole: (role: UserRole) => void;
  isDemoMode: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(DEMO_USER);
  const [isLoading, setIsLoading] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(true);

  useEffect(() => {
    // Check local storage for persistent demo state if in browser
    try {
      const savedUser = localStorage.getItem("mindtrace_user");
      if (savedUser) {
        setUser(JSON.parse(savedUser));
      } else {
        setUser(DEMO_USER);
      }
    } catch {
      setUser(DEMO_USER);
    }
  }, []);

  const login = async (email: string, _password?: string): Promise<boolean> => {
    setIsLoading(true);
    try {
      // If backend is running, we can attempt real login, fallback to demo user
      const loggedUser: User = {
        ...DEMO_USER,
        email,
        fullName: email.split("@")[0] || "Người dùng",
      };
      setUser(loggedUser);
      localStorage.setItem("mindtrace_user", JSON.stringify(loggedUser));
      return true;
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (email: string, fullName: string, _password?: string): Promise<boolean> => {
    setIsLoading(true);
    try {
      const newUser: User = {
        id: "usr_" + Math.random().toString(36).substring(2, 9),
        email,
        fullName,
        role: "USER",
        isVerified: false,
        createdAt: new Date().toISOString(),
      };
      setUser(newUser);
      localStorage.setItem("mindtrace_user", JSON.stringify(newUser));
      return true;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem("mindtrace_user");
  };

  const setRole = (role: UserRole) => {
    if (user) {
      const updated = { ...user, role };
      setUser(updated);
      localStorage.setItem("mindtrace_user", JSON.stringify(updated));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        register,
        logout,
        setRole,
        isDemoMode,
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

