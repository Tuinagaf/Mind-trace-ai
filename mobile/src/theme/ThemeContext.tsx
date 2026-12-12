import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemeMode = "light" | "dark";
export type BgThemeId = "paper" | "sage" | "dawn" | "mist" | "zen";

export interface BgThemeSpec {
  id: BgThemeId;
  label: string;
  desc: string;
  lightGradient: [string, string, string];
  darkGradient: [string, string, string];
  lightCanvas: string;
  darkCanvas: string;
  lightSwatch: string;
  darkSwatch: string;
}

export const BG_THEMES: BgThemeSpec[] = [
  {
    id: "paper",
    label: "Giấy ấm",
    desc: "Sáng ấm dịu mắt",
    lightGradient: ["#FBF8F3", "#F6F1E9", "#FAF7F2"],
    darkGradient: ["#0F1715", "#131F1C", "#0D1513"],
    lightCanvas: "#FAF7F2",
    darkCanvas: "#0F1715",
    lightSwatch: "#F4ECE0",
    darkSwatch: "#182724",
  },
  {
    id: "sage",
    label: "Sương rừng",
    desc: "Xanh lá tĩnh lặng",
    lightGradient: ["#EEF6F2", "#F5FAF7", "#EDF4F0"],
    darkGradient: ["#0C1A16", "#11241E", "#0A1512"],
    lightCanvas: "#F1F7F4",
    darkCanvas: "#0D1C18",
    lightSwatch: "#D7ECE2",
    darkSwatch: "#17332A",
  },
  {
    id: "dawn",
    label: "Bình minh",
    desc: "Nắng sớm nhẹ nhàng",
    lightGradient: ["#FDF4EC", "#FAF0E6", "#FCF7F1"],
    darkGradient: ["#1B1513", "#231B18", "#161110"],
    lightCanvas: "#FCF5EE",
    darkCanvas: "#1A1513",
    lightSwatch: "#F7DFCA",
    darkSwatch: "#32241E",
  },
  {
    id: "mist",
    label: "Mây trời",
    desc: "Xanh lam thanh thản",
    lightGradient: ["#EFF4FA", "#F5F8FC", "#ECF2F8"],
    darkGradient: ["#0E1620", "#14202E", "#0C131B"],
    lightCanvas: "#F2F6FB",
    darkCanvas: "#0F1722",
    lightSwatch: "#D8E6F5",
    darkSwatch: "#1C2E42",
  },
  {
    id: "zen",
    label: "Tĩnh tâm",
    desc: "Đơn sắc tối giản",
    lightGradient: ["#F6F6F5", "#F6F6F5", "#F6F6F5"],
    darkGradient: ["#111314", "#111314", "#111314"],
    lightCanvas: "#F6F6F5",
    darkCanvas: "#111314",
    lightSwatch: "#E7E7E4",
    darkSwatch: "#202325",
  },
];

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
  bgGradient: [string, string, string];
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
  bgGradient: ["#FBF8F3", "#F6F1E9", "#FAF7F2"],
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
  bgGradient: ["#0F1715", "#131F1C", "#0D1513"],
  bg: "#0F1715",
  text: "#EDF4F1",
  textSecondary: "#C2D3CD",
  textMuted: "#9AB0A8",
  accent: "#E39B7B",
  accentSoft: "rgba(227, 155, 123, 0.16)",
  warning: "#E8BC68",
};

const STORAGE_KEY = "mindtrace_mobile_theme";
const BG_THEME_KEY = "mindtrace_mobile_bg_theme";

interface ThemeContextValue {
  mode: ThemeMode;
  bgThemeId: BgThemeId;
  bgTheme: BgThemeSpec;
  colors: AppPalette;
  toggleTheme: () => void;
  setThemeMode: (mode: ThemeMode) => void;
  setBgThemeId: (id: BgThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: "light",
  bgThemeId: "paper",
  bgTheme: BG_THEMES[0],
  colors: LIGHT_PALETTE,
  toggleTheme: () => {},
  setThemeMode: () => {},
  setBgThemeId: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>(systemScheme === "dark" ? "dark" : "light");
  const [bgThemeId, setBgThemeState] = useState<BgThemeId>("paper");

  useEffect(() => {
    void Promise.all([
      AsyncStorage.getItem(STORAGE_KEY),
      AsyncStorage.getItem(BG_THEME_KEY),
    ]).then(([savedMode, savedBg]) => {
      if (savedMode === "light" || savedMode === "dark") {
        setMode(savedMode);
      }
      if (savedBg && BG_THEMES.some((t) => t.id === savedBg)) {
        setBgThemeState(savedBg as BgThemeId);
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

  const setBgThemeId = (id: BgThemeId) => {
    setBgThemeState(id);
    void AsyncStorage.setItem(BG_THEME_KEY, id);
  };

  const value = useMemo<ThemeContextValue>(() => {
    const spec = BG_THEMES.find((t) => t.id === bgThemeId) || BG_THEMES[0];
    const base = mode === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
    const canvas = mode === "dark" ? spec.darkCanvas : spec.lightCanvas;
    const bgGradient = mode === "dark" ? spec.darkGradient : spec.lightGradient;
    return {
      mode,
      bgThemeId,
      bgTheme: spec,
      colors: {
        ...base,
        canvas,
        bg: canvas,
        bgGradient,
      },
      toggleTheme,
      setThemeMode,
      setBgThemeId,
    };
  }, [mode, bgThemeId]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
