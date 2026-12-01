import { apiClient } from "./apiClient";

export type AllowedGender =
  | "male"
  | "female"
  | "non_binary"
  | "other"
  | "prefer_not_say";

export interface ProfilePatchPayload {
  full_name?: string;
  avatar_url?: string;
  birth_date?: string;
  gender?: AllowedGender;
  bio?: string;
}

export interface ProfilePatchResponse {
  id: string;
  full_name: string;
  email_masked: string;
  avatar_url: string | null;
  birth_date: string | null;
  gender: string | null;
  bio: string | null;
  role: string;
  is_verified: boolean;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
  confirm_password: string;
}

export interface ChangePasswordResponse {
  message: string;
}

export async function patchMyProfile(
  payload: ProfilePatchPayload
): Promise<ProfilePatchResponse> {
  return apiClient.patch<ProfilePatchResponse>("/me/profile", payload);
}

export async function changePassword(
  payload: ChangePasswordPayload
): Promise<ChangePasswordResponse> {
  return apiClient.post<ChangePasswordResponse>("/auth/change-password", payload);
}
