import React from "react";
import { Tabs, useRouter } from "expo-router";
import {
  Compass,
  Home,
  MessageCircle,
  Sparkles,
  User,
} from "lucide-react-native";
import { FloatingTabBar } from "@/components/FloatingTabBar";

export default function UserTabsLayout() {
  const router = useRouter();

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => (
        <FloatingTabBar
          {...props}
          elevatedRouteName="companion"
          hiddenRouteNames={["experts"]}
          onElevatedDoubleTap={() => router.push("/features/ai-analysis")}
          onSelectAiCounsel={() => router.push("/(user)/companion")}
          onSelectAiAnalysis={() => router.push("/features/ai-analysis")}
        />
      )}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Hôm nay",
          tabBarIcon: ({ color, size }) => <Home size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: "Khám phá",
          tabBarIcon: ({ color, size }) => <Compass size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="companion"
        options={{
          title: "AI",
          tabBarIcon: ({ color, size }) => <Sparkles size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: "Nhắn tin",
          tabBarIcon: ({ color, size }) => <MessageCircle size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Cá nhân",
          tabBarIcon: ({ color, size }) => <User size={size} color={color} />,
        }}
      />
      {/* Hidden tab route so router.push('/(user)/experts') keeps full compatibility */}
      <Tabs.Screen
        name="experts"
        options={{
          href: null,
          title: "Chuyên gia",
        }}
      />
    </Tabs>
  );
}
