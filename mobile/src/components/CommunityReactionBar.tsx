import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ear, Heart, Sparkles } from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable } from "@/components/MotionPrimitives";

export type CommunityReactionKind = "empathy" | "listen" | "encourage";

export interface CommunityReactionBarProps {
  counts: Partial<Record<CommunityReactionKind, number>>;
  onReact: (kind: CommunityReactionKind) => void;
  buttonSize?: number;
}

export function CommunityReactionBar({
  counts,
  onReact,
  buttonSize = 36,
}: CommunityReactionBarProps) {
  const { colors } = useTheme();
  const iconSize = buttonSize >= 38 ? 17 : 16;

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
        return (
          <BouncyPressable
            key={kind}
            onPress={() => onReact(kind)}
            style={[
              styles.iconBtn,
              {
                width: buttonSize,
                height: buttonSize,
                borderRadius: buttonSize / 2,
                backgroundColor: cnt > 0 ? tint + "18" : colors.surfaceAlt,
                borderColor: cnt > 0 ? tint + "45" : "transparent",
              },
            ]}
          >
            <Icon size={iconSize} color={tint} />
            {cnt > 0 ? (
              <View style={[styles.badge, { backgroundColor: tint }]}>
                <Text style={styles.badgeText}>{cnt > 99 ? "99+" : cnt}</Text>
              </View>
            ) : null}
          </BouncyPressable>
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
    color: "#FFFFFF",
    fontSize: 9.5,
    fontWeight: "900",
  },
});
