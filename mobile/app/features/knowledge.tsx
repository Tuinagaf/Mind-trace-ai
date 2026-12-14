import React from "react";
import { ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ScreenHeader } from "@/components/ScreenHeader";
import { AppBackground } from "@/components/AppBackground";
import { CommunityKnowledgeTab } from "@/components/CommunityKnowledgeTab";

export default function KnowledgeLibraryScreen() {
  return (
    <AppBackground>
      <SafeAreaView style={[styles.safe, { backgroundColor: "transparent" }]}>
        <ScreenHeader
          title="Thư viện Kiến thức"
          subtitle="50 tài liệu Việt Nam & Quốc tế đã kiểm duyệt"
        />
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          <CommunityKnowledgeTab />
        </ScrollView>
      </SafeAreaView>
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 44 },
});
