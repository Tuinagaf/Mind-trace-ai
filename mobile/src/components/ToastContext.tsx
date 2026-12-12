import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Bell, CheckCircle2, Sparkles, X } from "lucide-react-native";
import * as Haptics from "expo-haptics";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";

export interface ToastMessage {
  id: string;
  title: string;
  body?: string;
  variant?: "info" | "success" | "warning";
  tone?: "info" | "success" | "warning";
  route?: string;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastMessage, "id">) => void;
  unreadCount: number;
  refreshUnread: () => Promise<void>;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  unreadCount: 0,
  refreshUnread: async () => {},
});

function mapWebUrlToMobileRoute(actionUrl?: string | null): string {
  if (!actionUrl) return "/features/notifications";
  if (actionUrl.startsWith("/professional/clients")) return "/(pro)/clients";
  if (actionUrl.startsWith("/professional/profile")) return "/(pro)/profile";
  if (actionUrl.startsWith("/professional")) return "/(pro)";
  if (actionUrl.startsWith("/appointments")) return "/(user)/experts";
  if (actionUrl.startsWith("/consultation-chat")) return "/(user)/experts";
  if (actionUrl.startsWith("/messages")) return "/features/messages";
  if (actionUrl.startsWith("/community")) return "/(user)/explore";
  if (actionUrl.startsWith("/wellness")) return "/(user)/explore";
  return "/features/notifications";
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [current, setCurrent] = useState<ToastMessage | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const slideY = useRef(new Animated.Value(-140)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  const dismiss = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    Animated.parallel([
      Animated.timing(slideY, { toValue: -140, duration: 220, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
    ]).start(() => setCurrent(null));
  }, [opacity, slideY]);

  const showToast = useCallback(
    (toast: Omit<ToastMessage, "id">) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      const item: ToastMessage = {
        ...toast,
        variant: toast.variant ?? toast.tone ?? "info",
        body: toast.body ?? "",
        id: `${Date.now()}`,
      };
      setCurrent(item);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      slideY.setValue(-120);
      opacity.setValue(0);
      Animated.parallel([
        Animated.spring(slideY, {
          toValue: 0,
          damping: 16,
          stiffness: 180,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      ]).start();
      timerRef.current = setTimeout(dismiss, 4500);
    },
    [dismiss, opacity, slideY]
  );

  const refreshUnread = useCallback(async () => {
    if (!isAuthenticated) {
      setUnreadCount(0);
      return;
    }
    try {
      const data = await api.get<{
        items?: Array<{ id: string; title: string; message: string; is_read: boolean; action_url?: string }>;
        unread_count?: number;
      }>("/notifications?limit=10&offset=0");
      setUnreadCount(Number(data?.unread_count || 0));
      const items = Array.isArray(data?.items) ? data.items : [];
      if (!initializedRef.current) {
        items.forEach((n) => seenNotifIdsRef.current.add(n.id));
        initializedRef.current = true;
      } else {
        const brandNew = items.find((n) => !n.is_read && !seenNotifIdsRef.current.has(n.id));
        items.forEach((n) => seenNotifIdsRef.current.add(n.id));
        if (brandNew) {
          showToast({
            title: brandNew.title,
            body: brandNew.message,
            variant: "info",
            route: mapWebUrlToMobileRoute(brandNew.action_url),
          });
        }
      }
    } catch {
      // ignore transient network errors
    }
  }, [isAuthenticated, showToast]);

  useEffect(() => {
    if (!isAuthenticated) {
      initializedRef.current = false;
      seenNotifIdsRef.current.clear();
      setUnreadCount(0);
      return;
    }
    void refreshUnread();
    const id = setInterval(() => void refreshUnread(), 15000);
    return () => clearInterval(id);
  }, [isAuthenticated, refreshUnread]);

  return (
    <ToastContext.Provider value={{ showToast, unreadCount, refreshUnread }}>
      {children}
      {current && (
        <Animated.View
          style={[
            styles.bannerWrap,
            {
              top: Math.max(insets.top + 8, 16),
              opacity,
              transform: [{ translateY: slideY }],
            },
          ]}
        >
          <Pressable
            onPress={() => {
              const target = current.route;
              dismiss();
              if (target) router.push(target as any);
            }}
            style={[
              styles.bannerCard,
              {
                backgroundColor: colors.card,
                borderColor: current.variant === "warning" ? colors.warm : colors.primary,
                shadowColor: colors.shadowColor,
              },
            ]}
          >
            <View
              style={[
                styles.iconCircle,
                {
                  backgroundColor:
                    current.variant === "warning" ? colors.warmSoft : colors.primarySoft,
                },
              ]}
            >
              {current.variant === "success" ? (
                <CheckCircle2 size={18} color={colors.primary} />
              ) : current.variant === "warning" ? (
                <Bell size={18} color={colors.warm} />
              ) : (
                <Sparkles size={18} color={colors.primary} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
                {current.title}
              </Text>
              <Text style={[styles.body, { color: colors.inkMuted }]} numberOfLines={2}>
                {current.body}
              </Text>
            </View>
            <Pressable onPress={dismiss} hitSlop={10}>
              <X size={16} color={colors.inkMuted} />
            </Pressable>
          </Pressable>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  bannerWrap: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 999,
  },
  bannerCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 22,
    borderWidth: 1.2,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 10,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 13.5,
    fontWeight: "800",
  },
  body: {
    fontSize: 12,
    marginTop: 2,
    lineHeight: 16,
  },
});
