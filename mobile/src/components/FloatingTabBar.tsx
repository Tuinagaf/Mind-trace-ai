import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BouncyPressable } from "@/components/MotionPrimitives";
import { useTheme } from "@/theme/ThemeContext";

export interface FloatingTabBarProps {
  state: {
    index: number;
    routes: Array<{ key: string; name: string }>;
  };
  descriptors: Record<
    string,
    {
      options: {
        tabBarLabel?: unknown;
        title?: string;
        tabBarIcon?: (props: { focused: boolean; color: string; size: number }) => React.ReactNode;
      };
    }
  >;
  navigation?: {
    emit: (event: any) => any;
    navigate: (name: string) => void;
  };
  emitter?: {
    emit: (event: any) => any;
  };
  navigateToTab?: (routeKey: string) => void;
  elevatedRouteName?: string;
}

export function FloatingTabBar({
  state,
  descriptors,
  navigation,
  emitter,
  navigateToTab,
  elevatedRouteName,
}: FloatingTabBarProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.outer,
        {
          bottom: Math.max(insets.bottom, Platform.OS === "ios" ? 10 : 12),
        },
      ]}
    >
      <View
        style={[
          styles.dock,
          {
            backgroundColor: colors.tabDockBg,
            borderColor: colors.border,
            shadowColor: colors.shadowColor,
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label =
            typeof options.tabBarLabel === "string"
              ? options.tabBarLabel
              : typeof options.title === "string"
              ? options.title
              : route.name;
          const isFocused = state.index === index;
          const isElevated = elevatedRouteName === route.name;

          const onPress = () => {
            const event = (emitter ?? navigation)?.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event?.defaultPrevented) {
              if (navigateToTab) {
                navigateToTab(route.key);
              } else {
                navigation?.navigate(route.name);
              }
            }
          };

          const iconColor = isElevated
            ? colors.primaryForeground
            : isFocused
            ? colors.primary
            : colors.inkMuted;

          const renderedIcon = options.tabBarIcon
            ? options.tabBarIcon({
                focused: isFocused,
                color: iconColor,
                size: isElevated ? 23 : 20,
              })
            : null;

          if (isElevated) {
            return (
              <BouncyPressable
                key={route.key}
                onPress={onPress}
                style={styles.centerSlot}
              >
                <View
                  style={[
                    styles.centerBubble,
                    {
                      backgroundColor: colors.primary,
                      shadowColor: colors.primary,
                      borderColor: colors.canvas,
                    },
                  ]}
                >
                  {renderedIcon}
                </View>
                <Text
                  style={[
                    styles.centerLabel,
                    { color: isFocused ? colors.primary : colors.inkMuted },
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </BouncyPressable>
            );
          }

          return (
            <BouncyPressable
              key={route.key}
              onPress={onPress}
              style={styles.tabBtn}
            >
              <View
                style={[
                  styles.iconPill,
                  isFocused && { backgroundColor: colors.primarySoft },
                ]}
              >
                {renderedIcon}
              </View>
              <Text
                style={[
                  styles.label,
                  {
                    color: isFocused ? colors.primary : colors.inkMuted,
                    fontWeight: isFocused ? "800" : "600",
                  },
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </BouncyPressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: "absolute",
    left: 14,
    right: 14,
    zIndex: 50,
  },
  dock: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    height: 68,
    borderRadius: 32,
    borderWidth: 1,
    paddingHorizontal: 6,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 22,
    elevation: 12,
  },
  tabBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingVertical: 6,
  },
  iconPill: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  label: {
    fontSize: 10.5,
  },
  centerSlot: {
    flex: 1.1,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -24,
    gap: 3,
  },
  centerBubble: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 3.5,
    alignItems: "center",
    justifyContent: "center",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.32,
    shadowRadius: 14,
    elevation: 10,
  },
  centerLabel: {
    fontSize: 10.5,
    fontWeight: "800",
  },
});
