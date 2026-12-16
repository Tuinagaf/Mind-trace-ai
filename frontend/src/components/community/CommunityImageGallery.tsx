"use client";

import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { COPY_VI } from "../../../../shared/copy/vi";

interface CommunityImageGalleryProps {
  images: string[];
  altPrefix: string;
}

export function CommunityImageGallery({ images, altPrefix }: CommunityImageGalleryProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const count = images.length;

  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxIndex(null);
      } else if (e.key === "ArrowRight" && count > 1) {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % count));
      } else if (e.key === "ArrowLeft" && count > 1) {
        setLightboxIndex((prev) => (prev === null ? null : (prev - 1 + count) % count));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxIndex, count]);

  if (count === 0) return null;

  const visibleImages = images.slice(0, 4);
  const extraCount = count > 4 ? count - 4 : 0;

  return (
    <>
      {count === 1 ? (
        <button
          type="button"
          onClick={() => setLightboxIndex(0)}
          aria-label={COPY_VI.community.openImageAria}
          className="block w-full overflow-hidden rounded-2xl border border-border bg-[var(--surface-secondary)] group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <img
            src={images[0]}
            alt={altPrefix}
            className="w-full max-h-[28rem] object-cover group-hover:scale-[1.01] transition-transform duration-300 motion-reduce:transition-none"
          />
        </button>
      ) : count === 2 ? (
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl overflow-hidden border border-border bg-[var(--surface-secondary)]">
          {visibleImages.map((src, idx) => (
            <button
              key={`${src}-${idx}`}
              type="button"
              onClick={() => setLightboxIndex(idx)}
              aria-label={`${COPY_VI.community.openImageAria} ${idx + 1}`}
              className="relative aspect-[4/3] overflow-hidden group focus:outline-none"
            >
              <img
                src={src}
                alt={`${altPrefix} (${idx + 1})`}
                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 motion-reduce:transition-none"
              />
            </button>
          ))}
        </div>
      ) : count === 3 ? (
        <div className="grid grid-cols-2 grid-rows-2 gap-1.5 rounded-2xl overflow-hidden border border-border bg-[var(--surface-secondary)] max-h-[26rem]">
          <button
            type="button"
            onClick={() => setLightboxIndex(0)}
            aria-label={`${COPY_VI.community.openImageAria} 1`}
            className="relative row-span-2 overflow-hidden group focus:outline-none min-h-[160px] sm:min-h-[240px]"
          >
            <img
              src={images[0]}
              alt={`${altPrefix} (1)`}
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 motion-reduce:transition-none"
            />
          </button>
          {images.slice(1, 3).map((src, i) => {
            const idx = i + 1;
            return (
              <button
                key={`${src}-${idx}`}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                aria-label={`${COPY_VI.community.openImageAria} ${idx + 1}`}
                className="relative aspect-[4/3] overflow-hidden group focus:outline-none"
              >
                <img
                  src={src}
                  alt={`${altPrefix} (${idx + 1})`}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 motion-reduce:transition-none"
                />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl overflow-hidden border border-border bg-[var(--surface-secondary)]">
          {visibleImages.map((src, idx) => {
            const showMoreOverlay = idx === 3 && extraCount > 0;
            return (
              <button
                key={`${src}-${idx}`}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                aria-label={`${COPY_VI.community.openImageAria} ${idx + 1}`}
                className="relative aspect-[4/3] overflow-hidden group focus:outline-none"
              >
                <img
                  src={src}
                  alt={`${altPrefix} (${idx + 1})`}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 motion-reduce:transition-none"
                />
                {showMoreOverlay && (
                  <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                    <span className="text-2xl font-extrabold text-white tracking-tight">
                      +{extraCount}
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Fullscreen Lightbox Modal */}
      {lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxIndex(null)}
        >
          {/* Top Bar */}
          <div
            className="w-full max-w-5xl flex items-center justify-between mb-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="px-3 py-1 rounded-full bg-white/10 text-xs font-semibold">
              {lightboxIndex + 1} / {count}
            </span>
            <button
              type="button"
              onClick={() => setLightboxIndex(null)}
              aria-label={COPY_VI.community.lightboxCloseAria}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Main Image Area */}
          <div
            className="relative flex-1 w-full max-w-5xl flex items-center justify-center min-h-0"
            onClick={(e) => e.stopPropagation()}
          >
            {count > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIndex((lightboxIndex - 1 + count) % count)}
                aria-label={COPY_VI.community.lightboxPrevAria}
                className="absolute left-2 sm:left-4 z-10 w-11 h-11 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/15 flex items-center justify-center transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <img
              src={images[lightboxIndex]}
              alt={`${altPrefix} (${lightboxIndex + 1})`}
              className="max-h-[76vh] max-w-full object-contain rounded-xl shadow-2xl select-none"
            />

            {count > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIndex((lightboxIndex + 1) % count)}
                aria-label={COPY_VI.community.lightboxNextAria}
                className="absolute right-2 sm:right-4 z-10 w-11 h-11 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/15 flex items-center justify-center transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Thumbnail Strip */}
          {count > 1 && (
            <div
              className="mt-4 flex items-center gap-2 overflow-x-auto max-w-full pb-1"
              onClick={(e) => e.stopPropagation()}
            >
              {images.map((src, idx) => (
                <button
                  key={`${src}-thumb-${idx}`}
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  className={cn(
                    "w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 transition-all",
                    idx === lightboxIndex
                      ? "border-white scale-105 opacity-100"
                      : "border-transparent opacity-55 hover:opacity-85"
                  )}
                >
                  <img
                    src={src}
                    alt={`${altPrefix} thumbnail ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
