import { apiClient } from "@/lib/apiClient";

export interface ScaleOption {
  value: number;
  label: string;
}

export interface ScaleQuestion {
  id: string;
  order: number;
  text: string;
  subscale?: string;
  maps_to?: string;
}

export interface ScaleDefinition {
  code: string;
  tier: number;
  recall_period: string;
  title: string;
  description: string;
  disclaimer: string;
  estimated_minutes: number;
  options: ScaleOption[];
  questions: ScaleQuestion[];
  safety_item?: {
    id: string;
    included_in_total_score: boolean;
    text: string;
  };
}

export interface ScreeningV2RegistryResponse {
  disclaimer_vi: string;
  scales: {
    "PHQ-4": ScaleDefinition;
    "DASS-21-STRESS": ScaleDefinition;
    "DASS-21"?: ScaleDefinition;
  };
}

export interface QuickScreeningResult {
  id: string;
  questionnaire_code: "PHQ-4";
  score: number;
  max_score: number;
  phq2_score: number;
  gad2_score: number;
  severity_level: string;
  severity_label_vi: string;
  interpretation_vi: string;
  recommendations_vi: string[];
  recommended_tier2: string[];
  reusable_answers: Record<string, number>;
  is_crisis_signal: boolean;
  disclaimer_vi: string;
  created_at: string | null;
}

export interface Dass21StressResult {
  id: string;
  questionnaire_code: "DASS-21-STRESS";
  raw_score: number;
  score: number;
  max_score: number;
  severity_level: string;
  severity_label_vi: string;
  interpretation_vi: string;
  recommendations_vi: string[];
  is_crisis_signal: boolean;
  disclaimer_vi: string;
  created_at: string | null;
}

export interface Dass21SubscaleResult {
  label_vi: string;
  raw_score: number;
  score: number;
  max_score: number;
  severity_level: string;
  severity_label_vi: string;
}

export interface Dass21FullResult {
  id: string;
  questionnaire_code: "DASS-21";
  total_raw_score: number;
  score: number;
  max_score: number;
  severity_level: string;
  severity_label_vi: string;
  subscales: {
    depression: Dass21SubscaleResult;
    anxiety: Dass21SubscaleResult;
    stress: Dass21SubscaleResult;
  };
  interpretation_vi: string;
  recommendations_vi: string[];
  is_crisis_signal: boolean;
  disclaimer_vi: string;
  created_at: string | null;
}

export async function getScreeningV2Registry(): Promise<ScreeningV2RegistryResponse> {
  return apiClient.get<ScreeningV2RegistryResponse>("/questionnaires/registry/scales");
}

export async function submitQuickScreening(
  answers: Record<string, number>,
  safetyItemValue?: number
): Promise<QuickScreeningResult> {
  return apiClient.post<QuickScreeningResult>("/questionnaires/quick/submit", {
    answers,
    safety_item_value: safetyItemValue ?? null,
  });
}

export async function submitDass21Stress(
  answers: Record<string, number>
): Promise<Dass21StressResult> {
  return apiClient.post<Dass21StressResult>("/questionnaires/dass-stress/submit", {
    answers,
  });
}

export async function submitDass21Full(
  answers: Record<string, number>
): Promise<Dass21FullResult> {
  return apiClient.post<Dass21FullResult>("/questionnaires/dass21/submit", {
    answers,
  });
}
