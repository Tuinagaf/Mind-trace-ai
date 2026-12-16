import React, { useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { Ear, Heart, Sparkles } from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable } from "@/components/MotionPrimitives";

export type CommunityReactionKind = "empathy" | "listen" | "encourage";

export interface CommunityReactionBarProps {
  counts: Partial<Record<CommunityReactionKind, number>>;
  myReactions?: CommunityReactionKind[];
  onReact: (kind: CommunityReactionKind) => void;
  buttonSize?: number;
}

export function CommunityReactionBar({
  counts,
  myReactions = [],
  onReact,
  buttonSize = 36,
}: CommunityReactionBarProps) {
  const { colors } = useTheme();
  const iconSize = buttonSize >= 38 ? 17 : 16;
  const activeSet = new Set(myReactions);
  const scaleAnims = useRef<Record<CommunityReactionKind, Animated.Value>>({
    empathy: new Animated.Value(1),
    listen: new Animated.Value(1),
    encourage: new Animated.Value(1),
  }).current;

  const triggerPop = (kind: CommunityReactionKind) => {
    const anim = scaleAnims[kind];
    anim.setValue(0.84);
    Animated.spring(anim, {
      toValue: 1,
      friction: 4,
      tension: 160,
      useNativeDriver: true,
    }).start();
  };

  const items: ReadonlyArray<{
    kind: CommunityReactionKind;
    Icon: typeof Heart;
    tint: string;
    activeBg: string;
  }> = [
    { kind: "empathy", Icon: Heart, tint: "#F43F5E", activeBg: "#E11D48" },
    { kind: "listen", Icon: Ear, tint: "#0EA5E9", activeBg: "#0284C7" },
    { kind: "encourage", Icon: Sparkles, tint: "#F59E0B", activeBg: "#D97706" },
  ];

  return (
    <View style={styles.row}>
      {items.map(({ kind, Icon, tint, activeBg }) => {
        const cnt = Number(counts[kind] || 0);
        const isActive = activeSet.has(kind);
        return (
          <Animated.View
            key={kind}
            style={[
              styles.ringWrap,
              {
                borderRadius: (buttonSize + 6) / 2,
                borderColor: isActive ? tint + "66" : "transparent",
                backgroundColor: isActive ? tint + "1F" : "transparent",
                transform: [{ scale: scaleAnims[kind] }],
              },
            ]}
          >
            <BouncyPressable
              onPress={() => {
                triggerPop(kind);
                onReact(kind);
              }}
              style={[
                styles.iconBtn,
                {
                  width: buttonSize,
                  height: buttonSize,
                  borderRadius: buttonSize / 2,
                  backgroundColor: isActive
                    ? activeBg
                    : cnt > 0
                    ? tint + "18"
                    : colors.surfaceAlt,
                  borderColor: isActive
                    ? activeBg
                    : cnt > 0
                    ? tint + "55"
                    : "transparent",
                  borderWidth: isActive ? 2 : 1,
                },
              ]}
            >
              <Icon
                size={iconSize}
                color={isActive ? "#FFFFFF" : tint}
                fill={isActive && kind !== "listen" ? "#FFFFFF" : "none"}
                strokeWidth={isActive ? 2.6 : 2}
              />
              {cnt > 0 ? (
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor: isActive ? colors.card : tint,
                      borderColor: isActive ? activeBg : "transparent",
                      borderWidth: isActive ? 1.5 : 0,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.badgeText,
                      { color: isActive ? activeBg : "#FFFFFF" },
                    ]}
                  >
                    {cnt > 99 ? "99+" : cnt}
                  </Text>
                </View>
              ) : null}
            </BouncyPressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  ringWrap: {
    padding: 2,
    borderWidth: 1.5,
  },
  iconBtn: {
    position: "relative",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 9.5,
    fontWeight: "900",
  },
});
