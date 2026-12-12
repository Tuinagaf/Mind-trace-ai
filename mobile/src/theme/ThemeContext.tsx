import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemeMode = "light" | "dark";

export interface AppPalette {
  mode: ThemeMode;
  canvas: string;
  surface: string;
  surfaceAlt: string;
  card: string;
  primary: string;
  primarySoft: string;
  primaryForeground: string;
  warm: string;
  warmSoft: string;
  sun: string;
  sunSoft: string;
  cool: string;
  coolSoft: string;
  ink: string;
  inkMuted: string;
  border: string;
  danger: string;
  dangerSoft: string;
  tabDockBg: string;
  shadowColor: string;
  // Semantic aliases
  bg: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  warning: string;
}

export const LIGHT_PALETTE: AppPalette = {
  mode: "light",
  canvas: "#FAF8F5",
  surface: "#FFFFFF",
  surfaceAlt: "#F2EDE6",
  card: "#FFFFFF",
  primary: "#2E6F5E",
  primarySoft: "#E6F2EE",
  primaryForeground: "#FFFFFF",
  warm: "#C97D5D",
  warmSoft: "#FAEDE6",
  sun: "#D99B38",
  sunSoft: "#FDF4E1",
  cool: "#5B7FA3",
  coolSoft: "#EAF1F8",
  ink: "#1E2825",
  inkMuted: "#616E69",
  border: "#E5DFD6",
  danger: "#C84B4B",
  dangerSoft: "#FBEAEA",
  tabDockBg: "rgba(255, 255, 255, 0.96)",
  shadowColor: "#1B332C",
  bg: "#FAF8F5",
  text: "#1E2825",
  textSecondary: "#45534E",
  textMuted: "#616E69",
  accent: "#C97D5D",
  accentSoft: "#FAEDE6",
  warning: "#D99B38",
};

export const DARK_PALETTE: AppPalette = {
  mode: "dark",
  canvas: "#0F1715",
  surface: "#162220",
  surfaceAlt: "#1D2C29",
  card: "#182523",
  primary: "#6EC4AE",
  primarySoft: "rgba(110, 196, 174, 0.16)",
  primaryForeground: "#0E1D19",
  warm: "#E39B7B",
  warmSoft: "rgba(227, 155, 123, 0.16)",
  sun: "#E8BC68",
  sunSoft: "rgba(232, 188, 104, 0.15)",
  cool: "#88B0D9",
  coolSoft: "rgba(136, 176, 217, 0.16)",
  ink: "#EDF4F1",
  inkMuted: "#9AB0A8",
  border: "#283A36",
  danger: "#E87878",
  dangerSoft: "rgba(232, 120, 120, 0.16)",
  tabDockBg: "rgba(22, 34, 32, 0.96)",
  shadowColor: "#000000",
  bg: "#0F1715",
  text: "#EDF4F1",
  textSecondary: "#C2D3CD",
  textMuted: "#9AB0A8",
  accent: "#E39B7B",
  accentSoft: "rgba(227, 155, 123, 0.16)",
  warning: "#E8BC68",
};

const STORAGE_KEY = "mindtrace_mobile_theme";

interface ThemeContextValue {
  mode: ThemeMode;
  colors: AppPalette;
  toggleTheme: () => void;
  setThemeMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: "light",
  colors: LIGHT_PALETTE,
  toggleTheme: () => {},
  setThemeMode: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>(systemScheme === "dark" ? "dark" : "light");

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY).then((saved) => {
      if (saved === "light" || saved === "dark") {
        setMode(saved);
      }
    });
  }, []);

  const setThemeMode = (next: ThemeMode) => {
    setMode(next);
    void AsyncStorage.setItem(STORAGE_KEY, next);
  };

  const toggleTheme = () => {
    setThemeMode(mode === "light" ? "dark" : "light");
  };

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      colors: mode === "dark" ? DARK_PALETTE : LIGHT_PALETTE,
      toggleTheme,
      setThemeMode,
    }),
    [mode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
