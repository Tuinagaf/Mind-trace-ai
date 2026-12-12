import React, { useEffect, useRef } from "react";
import {
  Animated,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useTheme } from "@/theme/ThemeContext";

export function FadeSlideView({
  children,
  delay = 0,
  distance = 14,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(distance)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 320,
        delay,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        delay,
        damping: 18,
        stiffness: 160,
        useNativeDriver: true,
      }),
    ]).start();
  }, [delay, opacity, translateY]);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

export function BouncyPressable({
  children,
  onPress,
  disabled = false,
  haptic = true,
  style,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.96,
      stiffness: 350,
      damping: 20,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      stiffness: 280,
      damping: 18,
      useNativeDriver: true,
    }).start();
  };

  const handlePress = () => {
    if (disabled) return;
    if (haptic) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onPress?.();
  };

  return (
    <Pressable
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={handlePress}
      disabled={disabled}
    >
      <Animated.View style={[style, { transform: [{ scale }], opacity: disabled ? 0.55 : 1 }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

/** Native safe Markdown renderer matching Web FormattedArticleBody */
export function FormattedArticleText({ content }: { content?: string | null }) {
  const { colors } = useTheme();
  const raw = (content || "").replace(/\r\n/g, "\n").trim();
  if (!raw) return null;

  const lines = raw.split("\n");
  return (
    <View style={{ gap: 8 }}>
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return null;
        if (/^---+$/.test(trimmed)) {
          return (
            <View
              key={idx}
              style={{ height: 1, backgroundColor: colors.border, marginVertical: 4 }}
            />
          );
        }
        if (trimmed.startsWith("## ")) {
          return (
            <Text
              key={idx}
              style={{ fontSize: 16, fontWeight: "800", color: colors.ink, marginTop: 4 }}
            >
              {trimmed.slice(3)}
            </Text>
          );
        }
        if (trimmed.startsWith("> ")) {
          return (
            <View
              key={idx}
              style={{
                borderLeftWidth: 3,
                borderLeftColor: colors.primary,
                backgroundColor: colors.surfaceAlt,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 8,
              }}
            >
              <Text style={{ fontSize: 13.5, fontStyle: "italic", color: colors.ink, lineHeight: 20 }}>
                {trimmed.slice(2)}
              </Text>
            </View>
          );
        }
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <View key={idx} style={styles.bulletRow}>
              <Text style={{ color: colors.primary, fontWeight: "800" }}>•</Text>
              <Text style={{ flex: 1, fontSize: 14, color: colors.ink, lineHeight: 21 }}>
                {trimmed.replace(/^[-*•]\s+/, "").replace(/\*\*/g, "")}
              </Text>
            </View>
          );
        }
        return (
          <Text key={idx} style={{ fontSize: 14, color: colors.ink, lineHeight: 21 }}>
            {trimmed.replace(/\*\*/g, "")}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bulletRow: {
    flexDirection: "row",
    gap: 8,
    paddingLeft: 4,
  },
});
