"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/AuthContext";
import { hasAdminRole } from "@/components/layout/menuItems";

export type WorkspaceSpace = "user" | "expert" | "admin";

export const SPACE_COOKIE_NAME = "mt_space";

const VALID_SPACES = new Set<WorkspaceSpace>(["user", "expert", "admin"]);

export function readSpaceCookie(): WorkspaceSpace {
  if (typeof document === "undefined") return "user";
  const parts = (document.cookie || "").split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${SPACE_COOKIE_NAME}=`)) {
      const val = trimmed.slice(SPACE_COOKIE_NAME.length + 1).trim() as WorkspaceSpace;
      if (VALID_SPACES.has(val)) {
        return val;
      }
    }
  }
  return "user";
}

export function writeSpaceCookie(space: WorkspaceSpace): void {
  if (typeof document === "undefined") return;
  if (!VALID_SPACES.has(space)) return;
  document.cookie = `${SPACE_COOKIE_NAME}=${space}; Path=/; Max-Age=2592000; SameSite=Lax`;
}

export interface SpaceContextValue {
  activeSpace: WorkspaceSpace;
  availableSpaces: WorkspaceSpace[];
  setSpace: (space: WorkspaceSpace) => void;
}

const DEFAULT_SPACE_CTX: SpaceContextValue = {
  activeSpace: "user",
  availableSpaces: ["user"],
  setSpace: () => {},
};

const SpaceContext = createContext<SpaceContextValue>(DEFAULT_SPACE_CTX);

export function SpaceProvider({ children }: { children: React.ReactNode }) {
  const { status, rolesLoaded, adminRoles, expertApplicationStatus } = useAuth();

  const availableSpaces = useMemo<WorkspaceSpace[]>(() => {
    const list: WorkspaceSpace[] = ["user"];
    if (expertApplicationStatus === "approved") {
      list.push("expert");
    }
    if (hasAdminRole(adminRoles)) {
      list.push("admin");
    }
    return list;
  }, [adminRoles, expertApplicationStatus]);

  const [activeSpace, setActiveSpace] = useState<WorkspaceSpace>(() => readSpaceCookie());

  useEffect(() => {
    if (status === "loading" || rolesLoaded === false) return;
    const cookieSpace = readSpaceCookie();
    if (availableSpaces.includes(cookieSpace)) {
      if (activeSpace !== cookieSpace) {
        setActiveSpace(cookieSpace);
      }
      return;
    }
    if (!availableSpaces.includes(activeSpace)) {
      setActiveSpace("user");
      writeSpaceCookie("user");
    }
  }, [status, rolesLoaded, availableSpaces, activeSpace]);

  const setSpace = useCallback(
    (next: WorkspaceSpace) => {
      if (!availableSpaces.includes(next)) {
        setActiveSpace("user");
        writeSpaceCookie("user");
        return;
      }
      setActiveSpace(next);
      writeSpaceCookie(next);
    },
    [availableSpaces]
  );

  const value = useMemo<SpaceContextValue>(
    () => ({ activeSpace, availableSpaces, setSpace }),
    [activeSpace, availableSpaces, setSpace]
  );

  return <SpaceContext.Provider value={value}>{children}</SpaceContext.Provider>;
}

export function useSpace(): SpaceContextValue {
  return useContext(SpaceContext);
}
