import React from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle } from "react-native-svg";
import { useTheme } from "@/theme/ThemeContext";

export function AppBackground({ children }: { children: React.ReactNode }) {
  const { colors, mode, bgThemeId } = useTheme();
  const auraOpacity = bgThemeId === "zen" ? 0 : mode === "dark" ? 0.1 : 0.22;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <LinearGradient
        colors={colors.bgGradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {auraOpacity > 0 && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice">
            <Circle
              cx="340"
              cy="75"
              r="155"
              fill={
                bgThemeId === "dawn"
                  ? colors.warm
                  : bgThemeId === "mist"
                  ? colors.cool
                  : colors.primary
              }
              opacity={auraOpacity}
            />
            <Circle
              cx="45"
              cy="760"
              r="140"
              fill={
                bgThemeId === "dawn"
                  ? colors.sun
                  : bgThemeId === "mist"
                  ? colors.primary
                  : colors.warm
              }
              opacity={auraOpacity * 0.7}
            />
          </Svg>
        </View>
      )}
      {children}
    </View>
  );
}
