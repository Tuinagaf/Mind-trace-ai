import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/auth/AuthContext";
import { ThemeProvider, useTheme } from "@/theme/ThemeContext";
import { ToastProvider } from "@/components/ToastContext";
import { AnimatedBrandLogo } from "@/components/AnimatedBrandLogo";
import { NewUserTourModal } from "@/components/NewUserTourModal";
import { AppBackground } from "@/components/AppBackground";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
    },
  },
});

function RootNavigator() {
  const { colors, mode } = useTheme();
  const {
    isAuthenticated,
    isLoading,
    needsOnboarding,
    activeSpace,
    showTour,
    completeTour,
  } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    const rootGroup = segments[0];

    if (!isAuthenticated) {
      if (rootGroup !== "(auth)") {
        router.replace("/(auth)/login");
      }
      return;
    }

    if (needsOnboarding) {
      if ((segments as string[])[1] !== "onboarding") {
        router.replace("/(auth)/onboarding");
      }
      return;
    }

    if (rootGroup === "(auth)" || !rootGroup) {
      router.replace(activeSpace === "expert" ? "/(pro)" : "/(user)");
    }
  }, [isLoading, isAuthenticated, needsOnboarding, activeSpace, segments, router]);

  if (isLoading) {
    return (
      <View style={[styles.splash, { backgroundColor: colors.canvas }]}>
        <AnimatedBrandLogo size="lg" />
        <Text style={[styles.splashTitle, { color: colors.ink }]}>Mind Trace AI</Text>
        <Text style={[styles.splashSub, { color: colors.inkMuted }]}>
          Không gian dịu dàng cho tâm trí bạn
        </Text>
      </View>
    );
  }

  return (
    <>
      <StatusBar style={mode === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.canvas },
          animation: "slide_from_right",
        }}
      >
        <Stack.Screen name="index" options={{ animation: "fade" }} />
        <Stack.Screen name="(auth)" options={{ animation: "fade" }} />
        <Stack.Screen name="(user)" options={{ animation: "fade" }} />
        <Stack.Screen name="(pro)" options={{ animation: "fade" }} />
        <Stack.Screen
          name="expert/[id]"
          options={{ animation: "slide_from_right" }}
        />
        <Stack.Screen
          name="consultation/[id]"
          options={{ animation: "slide_from_bottom" }}
        />
        <Stack.Screen
          name="features/screening"
          options={{ animation: "slide_from_right" }}
        />
        <Stack.Screen
          name="features/ai-analysis"
          options={{ animation: "slide_from_right" }}
        />
        <Stack.Screen
          name="features/journal"
          options={{ animation: "slide_from_right" }}
        />
        <Stack.Screen
          name="features/my-analytics"
          options={{ animation: "slide_from_right" }}
        />
        <Stack.Screen
          name="features/community-post"
          options={{ animation: "slide_from_right" }}
        />
        <Stack.Screen
          name="features/tarot"
          options={{ animation: "fade_from_bottom" }}
        />
        <Stack.Screen
          name="features/numerology"
          options={{ animation: "fade_from_bottom" }}
        />
        <Stack.Screen
          name="features/notifications"
          options={{ animation: "slide_from_right" }}
        />
        <Stack.Screen
          name="features/support"
          options={{ animation: "slide_from_bottom" }}
        />
        <Stack.Screen
          name="features/vip"
          options={{ animation: "fade_from_bottom" }}
        />
        <Stack.Screen
          name="features/user-profile"
          options={{ animation: "slide_from_right" }}
        />
        <Stack.Screen
          name="features/become-expert"
          options={{ animation: "slide_from_right" }}
        />
        <Stack.Screen
          name="features/knowledge"
          options={{ animation: "slide_from_right" }}
        />
      </Stack>

      <NewUserTourModal
        visible={Boolean(isAuthenticated && !needsOnboarding && showTour)}
        onDone={() => void completeTour()}
      />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <AppBackground>
                <RootNavigator />
              </AppBackground>
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  splashTitle: {
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  splashSub: {
    fontSize: 14,
  },
});
