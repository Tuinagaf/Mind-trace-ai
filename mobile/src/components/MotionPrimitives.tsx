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

const OUTER_KEYS = new Set<keyof ViewStyle>([
  "flex",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "width",
  "minWidth",
  "maxWidth",
  "alignSelf",
  "margin",
  "marginTop",
  "marginBottom",
  "marginLeft",
  "marginRight",
  "marginHorizontal",
  "marginVertical",
  "position",
  "top",
  "bottom",
  "left",
  "right",
  "zIndex",
]);

function splitBoxStyle(style?: StyleProp<ViewStyle>): {
  outer: ViewStyle;
  inner: ViewStyle;
} {
  const flat = (StyleSheet.flatten(style) || {}) as ViewStyle;
  const outer: Record<string, any> = {};
  const inner: Record<string, any> = {};
  for (const [k, v] of Object.entries(flat)) {
    if (OUTER_KEYS.has(k as keyof ViewStyle)) {
      outer[k] = v;
    } else {
      inner[k] = v;
    }
  }
  if (outer.width !== undefined || outer.flex !== undefined || outer.flexGrow !== undefined) {
    inner.width = "100%";
  }
  return { outer, inner };
}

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
        duration: 300,
        delay,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        delay,
        damping: 18,
        stiffness: 165,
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
  onLongPress,
  delayLongPress = 320,
  disabled = false,
  haptic = true,
  style,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  disabled?: boolean;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const { outer, inner } = splitBoxStyle(style);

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

  const handleLongPress = () => {
    if (disabled || !onLongPress) return;
    if (haptic) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    onLongPress();
  };

  return (
    <Animated.View
      style={[
        outer,
        {
          transform: [{ scale }],
          opacity: disabled ? 0.55 : 1,
        },
      ]}
    >
      <Pressable
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={handlePress}
        onLongPress={onLongPress ? handleLongPress : undefined}
        delayLongPress={delayLongPress}
        disabled={disabled}
        style={inner}
      >
        {children}
      </Pressable>
    </Animated.View>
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
