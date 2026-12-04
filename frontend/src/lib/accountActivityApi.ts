import { apiClient } from "./apiClient";

export interface AuthSessionItem {
  family_id: string;
  platform: string;
  created_at: string | null;
  expires_at: string | null;
  is_current: boolean;
}

export interface RevokeSessionResponse {
  family_id: string;
  revoked: boolean;
}

export interface RevokeOtherSessionsResponse {
  revoked_count: number;
}

export interface MyCommunityPostItem {
  id: string;
  title: string | null;
  content: string;
  topic_code: string | null;
  is_anonymous: boolean;
  is_hidden: boolean;
  likes_count: number;
  comments_count: number;
  created_at: string | null;
}

export interface MyCommunityCommentItem {
  id: string;
  post_id: string;
  post_title: string | null;
  content: string;
  is_anonymous: boolean;
  created_at: string | null;
}

export interface TogglePostVisibilityResponse {
  id: string;
  is_hidden: boolean;
}

export async function listAuthSessions(): Promise<AuthSessionItem[]> {
  return apiClient.get<AuthSessionItem[]>("/auth/sessions");
}

export async function revokeAuthSession(
  familyId: string
): Promise<RevokeSessionResponse> {
  return apiClient.delete<RevokeSessionResponse>(
    `/auth/sessions/${encodeURIComponent(familyId)}`
  );
}

export async function revokeOtherSessions(): Promise<RevokeOtherSessionsResponse> {
  return apiClient.post<RevokeOtherSessionsResponse>(
    "/auth/sessions/revoke-others"
  );
}

export async function listMyCommunityPosts(
  limit = 50
): Promise<MyCommunityPostItem[]> {
  return apiClient.get<MyCommunityPostItem[]>(
    `/community/me/posts?limit=${limit}`
  );
}

export async function listMyCommunityComments(
  limit = 50
): Promise<MyCommunityCommentItem[]> {
  return apiClient.get<MyCommunityCommentItem[]>(
    `/community/me/comments?limit=${limit}`
  );
}

export async function toggleMyPostVisibility(
  postId: string,
  isHidden: boolean
): Promise<TogglePostVisibilityResponse> {
  return apiClient.patch<TogglePostVisibilityResponse>(
    `/community/posts/${encodeURIComponent(postId)}/hide`,
    { is_hidden: isHidden }
  );
}

export async function uploadMyAvatar(
  file: File
): Promise<{ avatar_url: string }> {
  const form = new FormData();
  form.append("file", file);
  return apiClient.post<{ avatar_url: string }>("/me/profile/avatar", form);
}
