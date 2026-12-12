import React from "react";
import { Stack } from "expo-router";
import { useTheme } from "@/theme/ThemeContext";

export default function AuthLayout() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.canvas },
        animation: "fade_from_bottom",
      }}
    />
  );
}
