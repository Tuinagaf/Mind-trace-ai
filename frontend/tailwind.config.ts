import type { Config } from "tailwindcss";
import { WARM_DAYLIGHT_COLORS } from "../shared/tokens/colors";
import { PALETTE } from "../shared/tokens/palette";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        ink: "var(--text-primary)",
        "ink-muted": "var(--text-muted)",
        sidebar: {
          DEFAULT: WARM_DAYLIGHT_COLORS.bg.surface,
          hover: WARM_DAYLIGHT_COLORS.bg.surfaceAlt,
          active: WARM_DAYLIGHT_COLORS.bg.surfaceAlt,
        },
        card: {
          DEFAULT: "var(--card)",
          hover: "var(--surface-secondary)",
          border: "var(--border)",
        },
        surface: {
          DEFAULT: "var(--surface)",
          secondary: "var(--surface-secondary)",
          subtle: "var(--bg)",
        },
        primary: {
          DEFAULT: "var(--primary)",
          hover: "var(--primary-hover)",
          foreground: "var(--primary-foreground)",
          glow: "rgba(74, 107, 93, 0.2)",
        },
        accent: {
          DEFAULT: "var(--accent-gold)",
          gold: WARM_DAYLIGHT_COLORS.accent.warm,
          goldGlow: "rgba(201, 138, 107, 0.25)",
          cyan: WARM_DAYLIGHT_COLORS.accent.cool,
          cyanGlow: "rgba(107, 140, 174, 0.25)",
          purple: WARM_DAYLIGHT_COLORS.primary,
          rose: "#C94A5A",
          emerald: WARM_DAYLIGHT_COLORS.primary,
        },
        text: {
          primary: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)",
        },
        border: {
          DEFAULT: "var(--border)",
          subtle: "var(--border)",
          active: "var(--primary)",
        },
        "sage-600": PALETTE["sage-600"],
        "sage-800": PALETTE["sage-800"],
        "terra-600": PALETTE["terra-600"],
        canvas: "var(--bg)",
        "surface-raised": "var(--surface-raised)",
        "surface-muted": "var(--surface-muted)",
        "border-strong": "var(--border-strong)",
        "text-on-accent": "var(--text-on-accent)",
        "sage-soft": PALETTE["sage-soft"],
        "terra-soft": PALETTE["terra-soft"],
        "sand-deep": PALETTE["sand-deep"],
        "slate-info": PALETTE["slate-info"],
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', "var(--font-sans)", "Quicksand", "system-ui", "-apple-system", "sans-serif"],
        heading: ['"Be Vietnam Pro"', "var(--font-heading)", "Quicksand", "system-ui", "-apple-system", "sans-serif"],
      },
      boxShadow: {
        glow: "0 0 25px -5px rgba(100, 87, 232, 0.25)",
        "glow-gold": "0 0 25px -5px rgba(255, 203, 36, 0.25)",
        "glow-cyan": "0 0 25px -5px rgba(73, 200, 220, 0.25)",
        card: "0 8px 32px 0 rgba(0, 0, 0, 0.37)",
      },
      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "astra-gradient": "linear-gradient(135deg, #6457E8 0%, #8B5CF6 50%, #FFCB24 100%)",
        "purple-card-gradient": "linear-gradient(180deg, rgba(33, 27, 56, 0.8) 0%, rgba(23, 19, 41, 0.95) 100%)",
        "gold-card-gradient": "linear-gradient(135deg, rgba(255, 203, 36, 0.15) 0%, rgba(100, 87, 232, 0.1) 100%)",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;

