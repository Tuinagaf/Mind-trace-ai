"use client";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { DailyTarotExperience } from "@/components/tarot/DailyTarotExperience";
import { COPY_VI } from "../../../../../shared/copy/vi";
import React, { useState } from "react";
import { Sparkles, Eye, RefreshCw, AlertCircle, Layers, HelpCircle } from "lucide-react";
import { TarotCard } from "@/types";

export default function TarotPage() {
  const [mode, setMode] = useState<"daily" | "single" | "three">("daily");
  const [userQuestion, setUserQuestion] = useState("");
  const [drawnCards, setDrawnCards] = useState<{ card: TarotCard; position: string; isFlipped: boolean }[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);

  const drawCards = () => {
    setIsDrawing(true);
    setDrawnCards([]);

    setTimeout(() => {
      // Shuffle cards
      const shuffled: TarotCard[] = [];

      if (mode === "daily" || mode === "single") {
        setDrawnCards([
          {
            card: shuffled[0],
            position: mode === "daily" ? COPY_VI.tarot.s1 : COPY_VI.tarot.s2,
            isFlipped: true,
          },
        ]);
      } else {
        setDrawnCards([
          { card: shuffled[0], position: COPY_VI.tarot.s3, isFlipped: true },
          { card: shuffled[1], position: COPY_VI.tarot.s4, isFlipped: true },
          { card: shuffled[2], position: COPY_VI.tarot.s5, isFlipped: true },
        ]);
      }
      setIsDrawing(false);
    }, 700);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div className="border-b border-[var(--border-strong)] pb-4">
        <div className="flex items-center gap-2 text-[var(--sage-800)] text-xs font-semibold mb-1">
          <Sparkles className="w-4 h-4 text-[var(--sage-800)]" />
          <span>{COPY_VI.tarot.s6}</span>
        </div>
        <h1 className="text-2xl font-extrabold text-ink">{COPY_VI.tarot.s7}</h1>
        <p className="text-xs text-ink-muted mt-1">
          
          {COPY_VI.tarot.s8}
        </p>
      </div>

      {/* Interactive 5-Card 3D Daily Tarot */}
      <DailyTarotExperience variant="page" />

      {/* Mandatory Framing Disclaimer */}
      <div className="p-4 rounded-2xl bg-[var(--terra-soft)] border border-[var(--border-strong)]/30 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[var(--sage-800)] flex-shrink-0 mt-0.5" />
        <div className="text-xs text-[var(--sage-800)] leading-relaxed">
          <p className="font-semibold text-[var(--sage-800)] mb-0.5">{COPY_VI.tarot.s9}</p>
          
          {COPY_VI.tarot.s10} <strong>{COPY_VI.tarot.s11}</strong>  {COPY_VI.tarot.s12}
        </div>
      </div>

      {/* Mode Selector */}
      <div className="astra-card p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { id: "daily", label: COPY_VI.tarot.s13, desc: COPY_VI.tarot.s14 },
            { id: "single", label: COPY_VI.tarot.s15, desc: COPY_VI.tarot.s16 },
            { id: "three", label: COPY_VI.tarot.s17, desc: COPY_VI.tarot.s18 },
          ].map((m) => {
            const isSelected = mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => {
                  setMode(m.id as any);
                  setDrawnCards([]);
                }}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  isSelected
                    ? "bg-surface-muted border-primary shadow-sm"
                    : "bg-surface-muted border-[var(--border-strong)] text-ink-muted hover:bg-surface-raised"
                }`}
              >
                <p className="text-xs font-bold text-ink mb-0.5">{m.label}</p>
                <p className="text-[10px] text-ink-muted">{m.desc}</p>
              </button>
            );
          })}
        </div>

        {mode !== "daily" && (
          <div>
            <label className="text-xs text-ink-muted font-semibold block mb-1">
              
              {COPY_VI.tarot.s19}
            </label>
            <input
              type="text"
              value={userQuestion}
              onChange={(e) => setUserQuestion(e.target.value)}
              placeholder={COPY_VI.tarot.s20}
              className="w-full bg-surface-muted border border-[var(--border-strong)] rounded-xl px-4 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
            />
          </div>
        )}

        <div className="flex justify-center pt-2">
          <button
            onClick={drawCards}
            disabled={isDrawing}
            className="min-h-[44px] px-8 py-3 rounded-xl gradient-btn-gold border-[var(--border-strong)] text-xs font-bold flex items-center gap-2 shadow-sm"
          >
            {isDrawing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin motion-reduce:animate-none" />
                <span>{COPY_VI.tarot.s21}</span>
              </>
            ) : (
              <>
                <Eye className="w-4 h-4" />
                <span>{COPY_VI.tarot.s22}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Cards Display Grid */}
      {drawnCards.length > 0 && (
        <div className="space-y-6 motion-safe:animate-in motion-safe:fade-in duration-500">
          <div
            className={`grid gap-6 ${
              drawnCards.length === 3 ? "grid-cols-1 md:grid-cols-3" : "grid-cols-1 max-w-md mx-auto"
            }`}
          >
            {drawnCards.map((item, idx) => (
              <div key={idx} className="astra-card p-5 flex flex-col items-center text-center space-y-4">
                <span className="text-[11px] font-bold text-[var(--sage-800)] uppercase tracking-wider">
                  {item.position}
                </span>

                {/* Card visual */}
                <div className="w-44 h-64 rounded-2xl overflow-hidden border-2 border-[var(--border-strong)]/50 shadow-md relative group">
                  {item.card?.imageUrl ? (
                    <img
                      src={item.card?.imageUrl}
                      alt={item.card?.nameVi ?? ""}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <EmptyState title={COPY_VI.tarot.s1} />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-3">
                    <span className="text-xs font-bold text-white drop-shadow-sm">{item.card?.nameEn ?? ""}</span>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-ink">{item.card?.nameVi ?? ""}</h3>
                  <p className="text-[10px] text-primary mt-0.5">{COPY_VI.tarot.s23} {item.card?.element ?? ""}</p>
                </div>

                {/* Keywords */}
                <div className="flex flex-wrap justify-center gap-1">
                  {(item.card?.keywords ?? []).map((kw, i) => (
                    <span key={i} className="text-[9px] px-2 py-0.5 rounded-md bg-surface-muted text-ink-muted border border-[var(--border-strong)]">
                      {kw}
                    </span>
                  ))}
                </div>

                {/* Interpretation */}
                <div className="text-left w-full space-y-2 bg-surface-muted p-3.5 rounded-xl border border-[var(--border-strong)]">
                  <p className="text-[11px] text-ink leading-relaxed">
                    <strong>{COPY_VI.tarot.s24}</strong> {item.card?.meaningUpright ?? ""}
                  </p>
                  <div className="pt-2 border-t border-[var(--border-strong)] text-[11px] text-[var(--sage-800)] leading-relaxed">
                    💡 <strong>{COPY_VI.tarot.s25}</strong> "{item.card?.reflectionPrompt ?? ""}"
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Reflection summary */}
          <div className="p-4 rounded-xl bg-surface-muted border border-primary/40 text-xs text-ink-muted leading-relaxed text-center">
            
            {COPY_VI.tarot.s26}
          </div>
        </div>
      )}
    </div>
  );
}

