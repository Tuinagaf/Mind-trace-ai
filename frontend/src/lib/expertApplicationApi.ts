import { apiClient, ApiError } from "@/lib/apiClient";

export type ExpertApplicationStatus = "pending" | "approved" | "rejected" | "cancelled" | "suspended";

export interface ExpertApplication {
  professional_id: string;
  status: ExpertApplicationStatus;
  review_reason: string | null;
  submitted_at: string | null;
  cancelled_at: string | null;
  has_evidence: boolean;
  title: string;
  bio: string;
  hourly_rate: string;
  specializations: string[];
  specialization_text: string | null;
  education: string | null;
  experience_years: number | null;
  workplace: string | null;
  introduction: string | null;
  degree_name?: string | null;
  degree_institution?: string | null;
  degree_year?: number | null;
  degree_number?: string | null;
  degree_evidence_url?: string | null;
}

export interface ExpertRegisterPayload {
  title: string;
  bio: string;
  hourly_rate: string;
  specializations: string[];
  license_number: string;
  issuing_authority: string;
  specialization_text: string;
  education: string;
  experience_years: number;
  workplace: string | null;
  introduction: string;
  degree_name?: string | null;
  degree_institution?: string | null;
  degree_year?: number | null;
  degree_number?: string | null;
  degree_evidence_url?: string | null;
}

export interface ExpertRegisterResponse {
  professional_id: string;
  status: ExpertApplicationStatus;
}

export interface ExpertEvidenceResponse {
  professional_id: string;
  status: ExpertApplicationStatus;
  evidence_uploaded: boolean;
  evidence_mime: string;
}

export interface ExpertCancelResponse {
  professional_id: string;
  status: ExpertApplicationStatus;
  cancelled_at: string | null;
}

export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_EVIDENCE_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

export const ALLOWED_EVIDENCE_EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png"];

export const EXPERT_FIELD_LIMITS = {
  title: 255,
  bio: 2000,
  hourly_rate: 100,
  specializationsMin: 1,
  specializationsMax: 10,
  specializationItemMax: 100,
  license_number: 100,
  issuing_authority: 255,
  specialization_text: 255,
  education: 255,
  experienceYearsMin: 0,
  experienceYearsMax: 80,
  workplace: 255,
  introduction: 1000,
} as const;

export type EvidenceValidationError = "too_large" | "invalid_type" | null;

export function validateEvidenceFile(file: File): EvidenceValidationError {
  if (file.size > MAX_EVIDENCE_BYTES) {
    return "too_large";
  }
  const mime = (file.type || "").toLowerCase();
  const lowerName = (file.name || "").toLowerCase();
  const hasAllowedExt = ALLOWED_EVIDENCE_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasAllowedMime = mime ? ALLOWED_EVIDENCE_MIME.has(mime) : false;

  if (!hasAllowedMime && !hasAllowedExt) {
    return "invalid_type";
  }
  if (mime && !hasAllowedMime) {
    return "invalid_type";
  }
  return null;
}

export async function getMyExpertApplication(): Promise<ExpertApplication | null> {
  try {
    return await apiClient.get<ExpertApplication>("/api/v1/professionals/me/application");
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function registerExpertApplication(
  payload: ExpertRegisterPayload
): Promise<ExpertRegisterResponse> {
  return apiClient.post<ExpertRegisterResponse>("/api/v1/professionals/register", payload);
}

export async function uploadExpertEvidence(file: File): Promise<ExpertEvidenceResponse> {
  const formData = new FormData();
  formData.append("file", file);
  return apiClient.post<ExpertEvidenceResponse>("/api/v1/professionals/me/evidence", formData);
}

export async function uploadDegreeEvidence(file: File): Promise<{ degree_evidence_url: string }> {
  const formData = new FormData();
  formData.append("file", file);
  return apiClient.post<{ degree_evidence_url: string }>(
    "/api/v1/professionals/me/degree-evidence",
    formData
  );
}

export async function cancelExpertApplication(): Promise<ExpertCancelResponse> {
  return apiClient.post<ExpertCancelResponse>("/api/v1/professionals/me/cancel");
}
