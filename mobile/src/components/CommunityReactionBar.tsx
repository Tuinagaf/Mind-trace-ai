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
  }> = [
    { kind: "empathy", Icon: Heart, tint: colors.warm },
    { kind: "listen", Icon: Ear, tint: colors.primary },
    { kind: "encourage", Icon: Sparkles, tint: colors.sun },
  ];

  return (
    <View style={styles.row}>
      {items.map(({ kind, Icon, tint }) => {
        const cnt = Number(counts[kind] || 0);
        const isActive = activeSet.has(kind);
        return (
          <Animated.View
            key={kind}
            style={{ transform: [{ scale: scaleAnims[kind] }] }}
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
                    ? tint
                    : cnt > 0
                    ? tint + "18"
                    : colors.surfaceAlt,
                  borderColor: isActive
                    ? tint
                    : cnt > 0
                    ? tint + "45"
                    : "transparent",
                  borderWidth: isActive ? 1.8 : 1,
                },
              ]}
            >
              <Icon
                size={iconSize}
                color={isActive ? "#FFFFFF" : tint}
                fill={isActive && kind !== "listen" ? "#FFFFFF" : "none"}
                strokeWidth={isActive ? 2.4 : 2}
              />
              {cnt > 0 ? (
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor: isActive ? colors.card : tint,
                      borderColor: isActive ? tint : "transparent",
                      borderWidth: isActive ? 1.2 : 0,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.badgeText,
                      { color: isActive ? tint : "#FFFFFF" },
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
    gap: 8,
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
