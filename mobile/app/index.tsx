import { Redirect } from "expo-router";
import { useAuth } from "@/auth/AuthContext";

export default function IndexScreen() {
  const { isAuthenticated, needsOnboarding, activeSpace } = useAuth();
  if (!isAuthenticated) return <Redirect href="/(auth)/login" />;
  if (needsOnboarding) return <Redirect href="/(auth)/onboarding" />;
  return <Redirect href={activeSpace === "expert" ? "/(pro)" : "/(user)"} />;
}
