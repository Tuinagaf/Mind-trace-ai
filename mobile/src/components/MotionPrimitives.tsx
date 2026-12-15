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

/** Inline Markdown parser for **bold** and *italic* without raw syntax leaking */
function renderInlineFormatted(text: string, baseColor: string, boldColor: string) {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let k = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(
        <Text key={`t-${k++}`} style={{ color: baseColor }}>
          {text.slice(lastIdx, match.index)}
        </Text>
      );
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <Text key={`b-${k++}`} style={{ fontWeight: "800", color: boldColor }}>
          {token.slice(2, -2)}
        </Text>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <Text key={`i-${k++}`} style={{ fontStyle: "italic", color: baseColor }}>
          {token.slice(1, -1)}
        </Text>
      );
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < text.length) {
    parts.push(
      <Text key={`e-${k++}`} style={{ color: baseColor }}>
        {text.slice(lastIdx)}
      </Text>
    );
  }
  return parts.length > 0 ? parts : text;
}

/** Native safe Markdown renderer matching Web FormattedArticleBody */
export function FormattedArticleText({ content }: { content?: string | null }) {
  const { colors } = useTheme();
  const raw = (content || "").replace(/\r\n/g, "\n").trim();
  if (!raw) return null;

  const lines = raw.split("\n");
  return (
    <View style={{ gap: 9 }}>
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return null;
        if (/^---+$/.test(trimmed)) {
          return (
            <View
              key={idx}
              style={{ height: 1, backgroundColor: colors.border, marginVertical: 6 }}
            />
          );
        }
        if (trimmed.startsWith("### ")) {
          return (
            <Text
              key={idx}
              style={{
                fontSize: 15,
                fontWeight: "800",
                color: colors.primary,
                marginTop: 6,
                lineHeight: 22,
              }}
            >
              {trimmed.slice(4).replace(/\*\*/g, "")}
            </Text>
          );
        }
        if (trimmed.startsWith("## ")) {
          return (
            <Text
              key={idx}
              style={{
                fontSize: 16.5,
                fontWeight: "900",
                color: colors.ink,
                marginTop: 10,
                lineHeight: 23,
              }}
            >
              {trimmed.slice(3).replace(/\*\*/g, "")}
            </Text>
          );
        }
        if (trimmed.startsWith("> ")) {
          return (
            <View
              key={idx}
              style={{
                borderLeftWidth: 3.5,
                borderLeftColor: colors.primary,
                backgroundColor: colors.surfaceAlt,
                paddingHorizontal: 13,
                paddingVertical: 10,
                borderRadius: 10,
                marginVertical: 2,
              }}
            >
              <Text style={{ fontSize: 13.5, fontStyle: "italic", color: colors.ink, lineHeight: 21 }}>
                {renderInlineFormatted(trimmed.slice(2), colors.ink, colors.ink)}
              </Text>
            </View>
          );
        }
        const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <View key={idx} style={styles.bulletRow}>
              <Text style={{ color: colors.primary, fontWeight: "800", fontSize: 14, minWidth: 18 }}>
                {numMatch[1]}.
              </Text>
              <Text style={{ flex: 1, fontSize: 14.5, color: colors.ink, lineHeight: 22 }}>
                {renderInlineFormatted(numMatch[2], colors.ink, colors.ink)}
              </Text>
            </View>
          );
        }
        if (/^[-*•]\s+/.test(trimmed)) {
          return (
            <View key={idx} style={styles.bulletRow}>
              <Text style={{ color: colors.primary, fontWeight: "900", fontSize: 14, marginTop: 1 }}>
                •
              </Text>
              <Text style={{ flex: 1, fontSize: 14.5, color: colors.ink, lineHeight: 22 }}>
                {renderInlineFormatted(trimmed.replace(/^[-*•]\s+/, ""), colors.ink, colors.ink)}
              </Text>
            </View>
          );
        }
        return (
          <Text key={idx} style={{ fontSize: 14.5, color: colors.ink, lineHeight: 22.5 }}>
            {renderInlineFormatted(trimmed, colors.ink, colors.ink)}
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
