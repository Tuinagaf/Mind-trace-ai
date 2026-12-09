import { COPY_VI } from "../../../../shared/copy/vi";

export type CommunityTopicCode =
  | "talk"
  | "study_work"
  | "love_family"
  | "healing"
  | "knowledge"
  | "sleep_rest"
  | "mindfulness"
  | "relationships";
export type CommunityReplyIntent = "listen" | "encourage" | "advice" | "experiences";
export type CommunityReactionKind = "empathy" | "listen" | "encourage";

export interface ReactionCounts {
  empathy: number;
  listen: number;
  encourage: number;
}

export interface ApiCommunityPost {
  id: string;
  author_profile_id?: string | null;
  author_name: string;
  author_avatar_url?: string | null;
  author_role?: string | null;
  author_professional_id?: string | null;
  author_attribution?: string | null;
  is_anonymous: boolean;
  anonymous_label?: string | null;
  title: string;
  topic_code?: CommunityTopicCode | string | null;
  reply_intent?: CommunityReplyIntent | string | null;
  image_url?: string | null;
  image_urls?: string[];
  content: string;
  tags: string[];
  likes_count: number;
  comments_count: number;
  approval_status?: string;
  ai_safety_status?: string | null;
  created_at: string;
  content_warning?: boolean;
}

export interface CommunityCommentNode {
  id: string;
  parent_id: string | null;
  depth: number;
  author_label: string;
  content: string;
  created_at: string;
}

export const MAX_COMMUNITY_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_COMMUNITY_IMAGES_PER_POST = 6;
export const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
export const MAX_COMMENT_DEPTH = 2;

export const COMMUNITY_TOPIC_OPTIONS: Array<{ code: CommunityTopicCode; label: string }> = [
  { code: "talk", label: COPY_VI.community.topicTalk },
  { code: "knowledge", label: COPY_VI.community.topicKnowledge },
  { code: "study_work", label: COPY_VI.community.topicStudyWork },
  { code: "love_family", label: COPY_VI.community.topicLoveFamily },
  { code: "healing", label: COPY_VI.community.topicHealing },
  { code: "sleep_rest", label: COPY_VI.community.topicSleepRest },
  { code: "mindfulness", label: COPY_VI.community.topicMindfulness },
  { code: "relationships", label: COPY_VI.community.topicRelationships },
];

export const REPLY_INTENT_OPTIONS: Array<{ code: CommunityReplyIntent | ""; label: string }> = [
  { code: "", label: COPY_VI.community.replyIntentNone },
  { code: "listen", label: COPY_VI.community.replyIntentListen },
  { code: "encourage", label: COPY_VI.community.replyIntentEncourage },
  { code: "advice", label: COPY_VI.community.replyIntentAdvice },
  { code: "experiences", label: COPY_VI.community.replyIntentExperiences },
];

export const REACTION_OPTIONS: Array<{ kind: CommunityReactionKind; label: string }> = [
  { kind: "empathy", label: COPY_VI.community.reactionEmpathy },
  { kind: "listen", label: COPY_VI.community.reactionListen },
  { kind: "encourage", label: COPY_VI.community.reactionEncourage },
];

export function getTopicLabel(code?: string | null): string {
  if (!code) return COPY_VI.community.topicTalk;
  const found = COMMUNITY_TOPIC_OPTIONS.find((item) => item.code === code);
  return found ? found.label : code;
}

export function validateCommunityImageFile(file: File): string | null {
  if (file.size > MAX_COMMUNITY_IMAGE_BYTES) {
    return COPY_VI.community.imageTooLarge;
  }
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return COPY_VI.community.imageInvalidType;
  }
  return null;
}

export function canReplyAtDepth(depth: number): boolean {
  return depth < MAX_COMMENT_DEPTH;
}

export function resolveCommunityAssetUrl(urlOrPath: string): string {
  if (/^https?:\/\//i.test(urlOrPath)) {
    return urlOrPath;
  }
  const base = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
  if (urlOrPath.startsWith("/")) {
    return `${base}${urlOrPath}`;
  }
  return `${base}/api/v1/community/posts/${urlOrPath}/image`;
}

export function buildCommunityImageUrl(postIdOrUrl: string, index?: number): string {
  if (postIdOrUrl.startsWith("/") || /^https?:\/\//i.test(postIdOrUrl)) {
    return resolveCommunityAssetUrl(postIdOrUrl);
  }
  const base = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
  const suffix = typeof index === "number" ? `?index=${index}` : "";
  return `${base}/api/v1/community/posts/${postIdOrUrl}/image${suffix}`;
}

export function getPostImageUrls(
  post: Pick<ApiCommunityPost, "id" | "image_url" | "image_urls">
): string[] {
  if (Array.isArray(post.image_urls) && post.image_urls.length > 0) {
    return post.image_urls.map((u) => resolveCommunityAssetUrl(u));
  }
  if (post.image_url) {
    return [resolveCommunityAssetUrl(post.image_url)];
  }
  return [];
}
