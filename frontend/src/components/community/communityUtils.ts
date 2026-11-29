import { COPY_VI } from "../../../../shared/copy/vi";

export type CommunityTopicCode = "talk" | "study_work" | "love_family" | "healing";
export type CommunityReplyIntent = "listen" | "encourage" | "advice" | "experiences";
export type CommunityReactionKind = "empathy" | "listen" | "encourage";

export interface ReactionCounts {
  empathy: number;
  listen: number;
  encourage: number;
}

export interface ApiCommunityPost {
  id: string;
  author_name: string;
  is_anonymous: boolean;
  anonymous_label?: string | null;
  title: string;
  topic_code?: CommunityTopicCode | string | null;
  reply_intent?: CommunityReplyIntent | string | null;
  image_url?: string | null;
  content: string;
  tags: string[];
  likes_count: number;
  comments_count: number;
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
export const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
export const MAX_COMMENT_DEPTH = 2;

export const COMMUNITY_TOPIC_OPTIONS: Array<{ code: CommunityTopicCode; label: string }> = [
  { code: "talk", label: COPY_VI.community.topics.talk },
  { code: "study_work", label: COPY_VI.community.topics.study_work },
  { code: "love_family", label: COPY_VI.community.topics.love_family },
  { code: "healing", label: COPY_VI.community.topics.healing },
];

export const REPLY_INTENT_OPTIONS: Array<{ code: CommunityReplyIntent | ""; label: string }> = [
  { code: "", label: COPY_VI.community.replyIntents.none },
  { code: "listen", label: COPY_VI.community.replyIntents.listen },
  { code: "encourage", label: COPY_VI.community.replyIntents.encourage },
  { code: "advice", label: COPY_VI.community.replyIntents.advice },
  { code: "experiences", label: COPY_VI.community.replyIntents.experiences },
];

export const REACTION_OPTIONS: Array<{ kind: CommunityReactionKind; label: string }> = [
  { kind: "empathy", label: COPY_VI.community.reactions.empathy },
  { kind: "listen", label: COPY_VI.community.reactions.listen },
  { kind: "encourage", label: COPY_VI.community.reactions.encourage },
];

export function getTopicLabel(code?: string | null): string {
  if (!code) return COPY_VI.community.topics.talk;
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

export function buildCommunityImageUrl(postId: string): string {
  const base = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
  return `${base}/api/v1/community/posts/${postId}/image`;
}
