import {
  LayoutDashboard,
  ClipboardList,
  Sparkles,
  BookOpen,
  History,
  Users,
  UserCheck,
  Calendar,
  Layers,
  Compass,
  User,
  Settings,
  BotMessageSquare,
  HeartHandshake,
} from "lucide-react";
import type React from "react";
import { COPY_VI } from "../../../../shared/copy/vi";

export interface MenuItem {
  name: string;
  href: string;
  icon: React.ElementType;
  section: string;
  badge?: string;
}

export const MENU_ITEMS: MenuItem[] = [
  { name: COPY_VI.nav.dashboard, href: "/dashboard", icon: LayoutDashboard, section: COPY_VI.nav.sectionOverview },
  { name: COPY_VI.nav.companion, href: "/companion", icon: BotMessageSquare, section: COPY_VI.nav.sectionOverview, badge: "AI" },
  { name: COPY_VI.nav.screening, href: "/screening", icon: ClipboardList, section: COPY_VI.nav.sectionMentalHealth, badge: "PHQ-9" },
  { name: COPY_VI.nav.aiAnalysis, href: "/ai-analysis", icon: Sparkles, section: COPY_VI.nav.sectionMentalHealth },
  { name: COPY_VI.nav.journal, href: "/journal", icon: BookOpen, section: COPY_VI.nav.sectionMentalHealth },
  { name: COPY_VI.nav.history, href: "/history", icon: History, section: COPY_VI.nav.sectionMentalHealth },
  { name: COPY_VI.nav.community, href: "/community", icon: Users, section: COPY_VI.nav.sectionCommunityExperts },
  { name: COPY_VI.nav.experts, href: "/experts", icon: UserCheck, section: COPY_VI.nav.sectionCommunityExperts },
  { name: COPY_VI.nav.appointments, href: "/appointments", icon: Calendar, section: COPY_VI.nav.sectionCommunityExperts },
  { name: COPY_VI.nav.professional, href: "/professional", icon: HeartHandshake, section: COPY_VI.nav.sectionCommunityExperts },
  { name: COPY_VI.nav.tarot, href: "/tarot", icon: Layers, section: COPY_VI.nav.sectionExploreAccount },
  { name: COPY_VI.nav.numerology, href: "/numerology", icon: Compass, section: COPY_VI.nav.sectionExploreAccount },
  { name: COPY_VI.nav.profile, href: "/profile", icon: User, section: COPY_VI.nav.sectionExploreAccount },
  { name: COPY_VI.nav.settings, href: "/settings", icon: Settings, section: COPY_VI.nav.sectionExploreAccount },
];
