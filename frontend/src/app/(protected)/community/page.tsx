"use client";

import { Card } from "@/components/ui/Card";
import { COPY_VI } from "../../../../../shared/copy/vi";
import React, { useState } from "react";
import {
  Users,
  Heart,
  MessageSquare,
  Share2,
  Flag,
  Send,
  Plus,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  X
} from "lucide-react";
import { MOCK_COMMUNITY_POSTS } from "../../../../../shared/fixtures/demo";
import { CommunityPost } from "@/types";
import { formatDateVi } from "@/lib/utils";

export default function CommunityPage() {
  const [posts, setPosts] = useState<CommunityPost[]>(MOCK_COMMUNITY_POSTS);
  const [isPosting, setIsPosting] = useState(false);
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");

  // Post creation state
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [tagInput, setTagInput] = useState<string>(COPY_VI.community.s1);

  // Report modal state
  const [reportingPostId, setReportingPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportSuccess, setReportSuccess] = useState(false);

  const handleCreatePost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;

    const newPost: CommunityPost = {
      id: "post_" + Date.now(),
      authorId: "usr_me",
      authorName: isAnonymous ? COPY_VI.community.s2 : COPY_VI.community.s3,
      isAnonymous,
      title,
      content,
      tags: tagInput.split(",").map((t) => t.trim()).filter(Boolean),
      likesCount: 1,
      commentsCount: 0,
      isLikedByUser: true,
      createdAt: new Date().toISOString(),
      comments: [],
    };

    setPosts([newPost, ...posts]);
    setTitle("");
    setContent("");
    setIsPosting(false);
  };

  const handleToggleLike = (postId: string) => {
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id === postId) {
          const isLiked = !p.isLikedByUser;
          return {
            ...p,
            isLikedByUser: isLiked,
            likesCount: isLiked ? p.likesCount + 1 : p.likesCount - 1,
          };
        }
        return p;
      })
    );
  };

  const handleAddComment = (postId: string) => {
    if (!commentText.trim()) return;

    setPosts((prev) =>
      prev.map((p) => {
        if (p.id === postId) {
          const newComments = [
            ...(p.comments || []),
            {
              id: "c_" + Date.now(),
              authorName: COPY_VI.community.s4,
              isAuthorAnonymous: false,
              content: commentText,
              createdAt: new Date().toISOString(),
              likesCount: 0,
            },
          ];
          return {
            ...p,
            commentsCount: newComments.length,
            comments: newComments,
          };
        }
        return p;
      })
    );

    setCommentText("");
  };

  const submitReport = () => {
    setReportSuccess(true);
    setTimeout(() => {
      setReportSuccess(false);
      setReportingPostId(null);
      setReportReason("");
    }, 2000);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E6E1D8] gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#4A6B5D] text-xs font-semibold mb-1">
            <Users className="w-4 h-4" />
            <span>{COPY_VI.community.s5}</span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#232925]">{COPY_VI.community.s6}</h1>
          <p className="text-xs text-[#646D67] mt-1">
            
            {COPY_VI.community.s7}
          </p>
        </div>

        <button
          onClick={() => setIsPosting(true)}
          className="gradient-btn-primary px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{COPY_VI.community.s8}</span>
        </button>
      </div>

      {/* Strict Privacy & Safety Notice */}
      <div className="p-3.5 rounded-xl bg-[#F3EFE9] border border-[#E6E1D8] flex items-center gap-3 text-xs text-[#646D67]">
        <ShieldCheck className="w-5 h-5 text-[#4A6B5D] flex-shrink-0" />
        <span>
          <strong>{COPY_VI.community.s9}</strong>  {COPY_VI.community.s10}
        </span>
      </div>

      {/* Post Creator Modal */}
      {isPosting && (
        <div className="astra-card p-6 md:p-8 space-y-4 border-[#4A6B5D]/60 shadow-glow">
          <div className="flex items-center justify-between pb-3 border-b border-[#E6E1D8]">
            <h3 className="text-sm font-bold text-[#232925]">{COPY_VI.community.s11}</h3>
            <button onClick={() => setIsPosting(false)} className="text-[#646D67] hover:text-[#232925]">
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleCreatePost} className="space-y-4">
            <div>
              <label className="text-xs text-[#646D67] font-semibold block mb-1">{COPY_VI.community.s12}</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder={COPY_VI.community.s13}
                className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl px-4 py-2.5 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
              />
            </div>

            <div>
              <label className="text-xs text-[#646D67] font-semibold block mb-1">{COPY_VI.community.s14}</label>
              <textarea
                rows={5}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                required
                placeholder={COPY_VI.community.s15}
                className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl p-4 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D] resize-none"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-[#646D67] font-semibold block mb-1">{COPY_VI.community.s16}</label>
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder={COPY_VI.community.s17}
                  className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
                />
              </div>

              <div className="flex items-center gap-2 pt-6">
                <input
                  type="checkbox"
                  id="anonCheck"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="accent-[#4A6B5D] rounded cursor-pointer"
                />
                <label htmlFor="anonCheck" className="text-xs text-[#232925] font-medium cursor-pointer">
                  
                  {COPY_VI.community.s18}
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsPosting(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-[var(--border-strong)] text-[#646D67] hover:text-[#232925]"
              >
                
                {COPY_VI.community.s19}
              </button>
              <button
                type="submit"
                className="gradient-btn-primary px-6 py-2 rounded-xl text-xs font-semibold"
              >
                
                {COPY_VI.community.s20}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Feed list */}
      <div className="space-y-4">
        {posts.map((post) => (
          <div key={post.id} className="astra-card p-6 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#F3EFE9] border border-[#4A6B5D]/40 flex items-center justify-center text-xs font-bold text-[#9A5D3F]">
                  {post.authorName.charAt(0)}
                </div>
                <div>
                  <span className="text-xs font-bold text-[#232925] flex items-center gap-1.5">
                    {post.authorName}
                    {post.isAnonymous && (
                      <span className="text-[10px] font-normal text-[#646D67]">{COPY_VI.community.s21}</span>
                    )}
                  </span>
                  <span className="text-[10px] text-[#646D67]">{formatDateVi(post.createdAt)}</span>
                </div>
              </div>

              <button
                onClick={() => setReportingPostId(post.id)}
                className="text-[#646D67] hover:text-[#9A5D3F] p-1.5 rounded-lg transition-colors"
                title={COPY_VI.community.s22}
              >
                <Flag className="w-3.5 h-3.5" />
              </button>
            </div>

            <h3 className="text-sm font-bold text-[#232925]">{post.title}</h3>
            <p className="text-xs text-[#646D67] leading-relaxed whitespace-pre-line">
              {post.content}
            </p>

            {/* Tags */}
            <div className="flex flex-wrap gap-1.5">
              {post.tags.map((tag, idx) => (
                <span key={idx} className="text-[10px] px-2 py-0.5 rounded-md bg-[#FAF8F5] text-[#4A6B5D] border border-[#E6E1D8]">
                  #{tag}
                </span>
              ))}
            </div>

            {/* Action Bar */}
            <div className="flex items-center gap-6 pt-3 border-t border-[#E6E1D8] text-xs">
              <button
                onClick={() => handleToggleLike(post.id)}
                className={`flex items-center gap-1.5 transition-colors ${
                  post.isLikedByUser ? "text-[#9A5D3F] font-bold" : "text-[#646D67] hover:text-[#9A5D3F]"
                }`}
              >
                <Heart className={`w-4 h-4 ${post.isLikedByUser ? "fill-[#9A5D3F]" : ""}`} />
                <span>{post.likesCount}  {COPY_VI.community.s23}</span>
              </button>

              <button
                onClick={() =>
                  setActiveCommentPostId(activeCommentPostId === post.id ? null : post.id)
                }
                className="flex items-center gap-1.5 text-[#646D67] hover:text-[#4A6B5D] transition-colors"
              >
                <MessageSquare className="w-4 h-4" />
                <span>{post.commentsCount}  {COPY_VI.community.s24}</span>
              </button>
            </div>

            {/* Comments Thread */}
            {activeCommentPostId === post.id && (
              <div className="mt-4 pt-4 border-t border-[#E6E1D8] space-y-3 bg-[#FAF8F5] p-4 rounded-xl">
                {/* Existing comments */}
                {post.comments && post.comments.length > 0 ? (
                  <div className="space-y-2.5">
                    {post.comments.map((c) => (
                      <div key={c.id} className="p-2.5 rounded-lg bg-[#FFFFFF] border border-[#E6E1D8] text-xs">
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-semibold text-[#9A5D3F]">{c.authorName}</span>
                          <span className="text-[10px] text-[#646D67]">{formatDateVi(c.createdAt)}</span>
                        </div>
                        <p className="text-[#646D67] leading-relaxed">{c.content}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#646D67] italic">{COPY_VI.community.s25}</p>
                )}

                {/* Add comment box */}
                <div className="flex gap-2 pt-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={COPY_VI.community.s26}
                    className="flex-1 bg-[#FFFFFF] border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
                  />
                  <button
                    onClick={() => handleAddComment(post.id)}
                    className="px-4 py-2 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{COPY_VI.community.s27}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Report Modal */}
      {reportingPostId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-[#FFFFFF] border border-[#9A5D3F] rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setReportingPostId(null)}
              className="absolute top-4 right-4 text-[#646D67] hover:text-[#232925]"
            >
              <X className="w-5 h-5" />
            </button>

            {reportSuccess ? (
              <div className="text-center py-6 space-y-2">
                <CheckCircle2 className="w-12 h-12 text-[#4A6B5D] mx-auto" />
                <h3 className="text-sm font-bold text-[#232925]">{COPY_VI.community.s28}</h3>
                <p className="text-xs text-[#646D67]">
                  
                  {COPY_VI.community.s29}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-[#9A5D3F]">
                  <AlertTriangle className="w-5 h-5" />
                  <h3 className="text-sm font-bold">{COPY_VI.community.s30}</h3>
                </div>
                <p className="text-xs text-[#646D67]">
                  
                  {COPY_VI.community.s31}
                </p>
                <div className="space-y-2">
                  {[
                    COPY_VI.community.s32,
                    COPY_VI.community.s33,
                    COPY_VI.community.s34,
                    COPY_VI.community.s35,
                  ].map((reason, idx) => (
                    <label
                      key={idx}
                      className="flex items-center gap-2 p-2.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-xs text-[#232925] cursor-pointer hover:border-[#4A6B5D]"
                    >
                      <input
                        type="radio"
                        name="report"
                        value={reason}
                        onChange={(e) => setReportReason(e.target.value)}
                        className="accent-[#4A6B5D]"
                      />
                      <span>{reason}</span>
                    </label>
                  ))}
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    onClick={() => setReportingPostId(null)}
                    className="px-4 py-2 rounded-xl text-xs text-[#646D67]"
                  >
                    
                    {COPY_VI.community.s36}
                  </button>
                  <button
                    onClick={submitReport}
                    disabled={!reportReason}
                    className="px-4 py-2 rounded-xl bg-[#9A5D3F] text-white text-xs font-semibold disabled:opacity-40"
                  >
                    
                    {COPY_VI.community.s37}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

