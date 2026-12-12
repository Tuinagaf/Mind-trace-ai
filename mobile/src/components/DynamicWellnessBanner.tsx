import React, { useMemo } from "react";
import { StyleSheet, View, ViewStyle, StyleProp } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Path } from "react-native-svg";

type DayPeriod = "morning" | "afternoon" | "evening";

interface AtmosphereTheme {
  colors: [string, string, string];
  accentFill: string;
  period: DayPeriod;
  periodLabel: string;
  dayTag: string;
}

const DAY_NAMES_VI = [
  "Chủ nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
];

// 7 subtle daily calm palettes × 3 periods (Morning / Afternoon / Evening)
// Strictly Calm Wellness palette — high contrast for white foreground text
const MORNING_PALETTES: Array<[string, string, string]> = [
  ["#2E6F5E", "#4A8C78", "#7FB09C"], // CN: Sage Dawn
  ["#2B6A64", "#43877F", "#72ADA3"], // T2: Misty Mint
  ["#336B58", "#508A73", "#84AE98"], // T3: Morning Dew
  ["#2F6973", "#488692", "#78ABB4"], // T4: Calm Horizon
  ["#3A6D5C", "#5B8E7A", "#8EB3A0"], // T5: Pine Light
  ["#2D6E62", "#4B8F81", "#7EB5A7"], // T6: Fresh Leaf
  ["#356B63", "#568D84", "#86B3AA"], // T7: Soft Sunrise
];

const AFTERNOON_PALETTES: Array<[string, string, string]> = [
  ["#3B6B5C", "#668975", "#A49071"], // CN: Warm Sunlit Sage
  ["#2F635B", "#528176", "#8B9579"], // T2: Soft Terracotta Hint
  ["#35606E", "#4F7E8D", "#7FA0AA"], // T3: Clear Afternoon Sky
  ["#3D6958", "#618B76", "#9AA583"], // T4: Olive Warmth
  ["#326761", "#54877F", "#8EA496"], // T5: Tranquil Breeze
  ["#416759", "#6C8976", "#A99377"], // T6: Golden Calm
  ["#2E626A", "#4D8088", "#83A5A8"], // T7: Coastal Mist
];

const EVENING_PALETTES: Array<[string, string, string]> = [
  ["#1A3A36", "#254F4A", "#356A62"], // CN: Deep Pine Night
  ["#1B3442", "#26495B", "#3A6478"], // T2: Twilight Slate
  ["#1D3C35", "#2A544A", "#3D7063"], // T3: Quiet Forest
  ["#1E3545", "#2B4A60", "#3F647D"], // T4: Starlight Calm
  ["#193B39", "#24524E", "#366D67"], // T5: Midnight Jade
  ["#223743", "#314E5D", "#476A7B"], // T6: Soft Dusk
  ["#1A383A", "#275052", "#3A6B6C"], // T7: Moonlight Rest
];

export function getDailyAtmosphere(date = new Date()): AtmosphereTheme {
  const hour = date.getHours();
  const dow = date.getDay(); // 0..6
  const period: DayPeriod =
    hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 18 ? "afternoon" : "evening";

  const colors =
    period === "morning"
      ? MORNING_PALETTES[dow]
      : period === "afternoon"
      ? AFTERNOON_PALETTES[dow]
      : EVENING_PALETTES[dow];

  const periodLabel =
    period === "morning"
      ? "Sáng tĩnh lặng"
      : period === "afternoon"
      ? "Chiều thư thái"
      : "Tối dịu êm";

  return {
    colors,
    accentFill: "rgba(255, 255, 255, 0.14)",
    period,
    periodLabel,
    dayTag: DAY_NAMES_VI[dow],
  };
}

export function DynamicWellnessBanner({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const atmosphere = useMemo(() => getDailyAtmosphere(), []);

  return (
    <LinearGradient
      colors={atmosphere.colors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.container, style]}
    >
      {/* Minimalist Ambient Geometric Art changing by Morning / Afternoon / Evening */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%" viewBox="0 0 360 190" preserveAspectRatio="xMidYMid slice">
          {atmosphere.period === "morning" && (
            <>
              <Circle cx="315" cy="32" r="72" fill="rgba(255,244,218,0.14)" />
              <Circle cx="315" cy="32" r="42" fill="rgba(255,244,218,0.16)" />
              <Path
                d="M-20 160 Q 95 110 195 145 T 390 128 L 390 210 L -20 210 Z"
                fill="rgba(255,255,255,0.08)"
              />
            </>
          )}
          {atmosphere.period === "afternoon" && (
            <>
              <Circle cx="325" cy="24" r="56" fill="rgba(255,238,210,0.15)" />
              <Path
                d="M-10 135 Q 90 95 185 130 T 380 112 L 380 200 L -10 200 Z"
                fill="rgba(255,255,255,0.09)"
              />
              <Path
                d="M-10 165 Q 115 135 225 158 T 380 148 L 380 210 L -10 210 Z"
                fill="rgba(255,255,255,0.06)"
              />
            </>
          )}
          {atmosphere.period === "evening" && (
            <>
              {/* Minimalist Crescent Moon */}
              <Path
                d="M312 20 A 26 26 0 1 0 338 48 A 20 20 0 1 1 312 20 Z"
                fill="rgba(232,244,240,0.22)"
              />
              <Circle cx="268" cy="28" r="2.2" fill="rgba(255,255,255,0.4)" />
              <Circle cx="290" cy="58" r="1.6" fill="rgba(255,255,255,0.32)" />
              <Circle cx="242" cy="46" r="1.4" fill="rgba(255,255,255,0.28)" />
              <Path
                d="M-20 162 Q 110 124 230 156 T 390 140 L 390 210 L -20 210 Z"
                fill="rgba(255,255,255,0.06)"
              />
            </>
          )}
        </Svg>
      </View>

      {children}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 24,
    padding: 18,
    overflow: "hidden",
    gap: 12,
  },
});
