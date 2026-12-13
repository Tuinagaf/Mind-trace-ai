import React, { useRef, useState } from "react";
import { Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Brain, MessageCircleHeart } from "lucide-react-native";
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
        href?: string | null;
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
  onElevatedDoubleTap?: () => void;
  onSelectAiCounsel?: () => void;
  onSelectAiAnalysis?: () => void;
  hiddenRouteNames?: string[];
}

export function FloatingTabBar({
  state,
  descriptors,
  navigation,
  emitter,
  navigateToTab,
  elevatedRouteName,
  onElevatedDoubleTap,
  onSelectAiCounsel,
  onSelectAiAnalysis,
  hiddenRouteNames = [],
}: FloatingTabBarProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [aiMenuOpen, setAiMenuOpen] = useState(false);

  const popupAnim = useRef(new Animated.Value(0)).current;
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapRef = useRef<number>(0);

  const openAiMenu = () => {
    setAiMenuOpen(true);
    popupAnim.setValue(0);
    Animated.spring(popupAnim, {
      toValue: 1,
      damping: 14,
      stiffness: 220,
      useNativeDriver: true,
    }).start();
  };

  const closeAiMenu = () => {
    Animated.timing(popupAnim, {
      toValue: 0,
      duration: 150,
      useNativeDriver: true,
    }).start(() => setAiMenuOpen(false));
  };

  const visibleRoutes = state.routes
    .map((route, idx) => ({ route, idx }))
    .filter(({ route }) => {
      if (hiddenRouteNames.includes(route.name)) return false;
      const opts = descriptors[route.key]?.options;
      if (opts && opts.href === null) return false;
      return true;
    });

  const bottomOffset = Math.max(insets.bottom, Platform.OS === "ios" ? 10 : 12);

  return (
    <>
      {/* Backdrop + Split Twin AI Popup on Long Press */}
      {aiMenuOpen && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <Pressable
            onPress={closeAiMenu}
            style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(15, 23, 21, 0.28)" }]}
          />
          <View
            pointerEvents="box-none"
            style={[styles.aiPopupAnchor, { bottom: bottomOffset + 86 }]}
          >
            <Animated.View
              style={[
                styles.aiPopupRow,
                {
                  opacity: popupAnim,
                  transform: [
                    {
                      translateY: popupAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [26, 0],
                      }),
                    },
                    {
                      scale: popupAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.82, 1],
                      }),
                    },
                  ],
                },
              ]}
            >
              {/* Left Bubble: AI Tâm sự */}
              <BouncyPressable
                onPress={() => {
                  closeAiMenu();
                  onSelectAiCounsel?.();
                }}
                style={[
                  styles.aiChoicePill,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.primary,
                    shadowColor: colors.shadowColor,
                  },
                ]}
              >
                <View style={[styles.aiChoiceIcon, { backgroundColor: colors.primarySoft }]}>
                  <MessageCircleHeart size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={[styles.aiChoiceTitle, { color: colors.ink }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    AI Tâm sự
                  </Text>
                  <Text
                    style={[styles.aiChoiceSub, { color: colors.inkMuted }]}
                    numberOfLines={1}
                  >
                    Trò chuyện 1-1
                  </Text>
                </View>
              </BouncyPressable>

              {/* Right Bubble: AI Phân tích */}
              <BouncyPressable
                onPress={() => {
                  closeAiMenu();
                  onSelectAiAnalysis?.();
                }}
                style={[
                  styles.aiChoicePill,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.warm,
                    shadowColor: colors.shadowColor,
                  },
                ]}
              >
                <View style={[styles.aiChoiceIcon, { backgroundColor: colors.warmSoft }]}>
                  <Brain size={18} color={colors.warm} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={[styles.aiChoiceTitle, { color: colors.ink }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    AI Phân tích
                  </Text>
                  <Text
                    style={[styles.aiChoiceSub, { color: colors.inkMuted }]}
                    numberOfLines={1}
                  >
                    Hỏi sâu cảm xúc
                  </Text>
                </View>
              </BouncyPressable>
            </Animated.View>
          </View>
        </View>
      )}

      <View pointerEvents="box-none" style={[styles.outer, { bottom: bottomOffset }]}>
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
          {visibleRoutes.map(({ route, idx }) => {
            const { options } = descriptors[route.key];
            const label =
              typeof options.tabBarLabel === "string"
                ? options.tabBarLabel
                : typeof options.title === "string"
                ? options.title
                : route.name;
            const isFocused = state.index === idx;
            const isElevated = elevatedRouteName === route.name;

            const navigateDirect = () => {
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

            const onElevatedPress = () => {
              if (aiMenuOpen) {
                closeAiMenu();
                return;
              }
              const now = Date.now();
              if (onElevatedDoubleTap && now - lastTapRef.current < 280) {
                if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
                lastTapRef.current = 0;
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                onElevatedDoubleTap();
                return;
              }
              lastTapRef.current = now;
              if (onElevatedDoubleTap) {
                tapTimerRef.current = setTimeout(() => {
                  lastTapRef.current = 0;
                  navigateDirect();
                }, 220);
              } else {
                navigateDirect();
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
                  onPress={onElevatedPress}
                  onLongPress={onSelectAiCounsel || onSelectAiAnalysis ? openAiMenu : undefined}
                  delayLongPress={280}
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
                      { color: isFocused || aiMenuOpen ? colors.primary : colors.inkMuted },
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
                onPress={navigateDirect}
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
    </>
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
    flex: 1.05,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -24,
    gap: 3,
  },
  centerBubble: {
    width: 56,
    height: 56,
    borderRadius: 28,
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
  aiPopupAnchor: {
    position: "absolute",
    left: 14,
    right: 14,
    zIndex: 60,
    alignItems: "center",
  },
  aiPopupRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
    width: "100%",
  },
  aiChoicePill: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 11,
    borderRadius: 20,
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 12,
  },
  aiChoiceIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  aiChoiceTitle: {
    fontSize: 13,
    fontWeight: "800",
  },
  aiChoiceSub: {
    fontSize: 10.5,
    marginTop: 1,
  },
});
