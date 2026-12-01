"use client";

import { Card } from "@/components/ui/Card";
import { COPY_VI } from "../../../../../shared/copy/vi";
import React, { useState } from "react";
import { Compass, Sparkles, Calendar, ArrowRight, AlertCircle, HelpCircle, User } from "lucide-react";
import { NumerologyResult } from "@/types";

export default function NumerologyPage() {
  const [birthDate, setBirthDate] = useState("1996-08-15");
  const [fullName, setFullName] = useState<string>(COPY_VI.numerology.s1);
  const [result, setResult] = useState<NumerologyResult | null>(null);

  // Life Path Number Calculation (Pythagorean)
  const calculateLifePath = (dateStr: string) => {
    const digits = dateStr.replace(/-/g, "").split("").map(Number);
    let sum = digits.reduce((acc, curr) => acc + curr, 0);

    const reduceToSingleOrMaster = (n: number): number => {
      if (n === 11 || n === 22 || n === 33) return n;
      if (n < 10) return n;
      const nextSum = String(n)
        .split("")
        .map(Number)
        .reduce((a, b) => a + b, 0);
      return reduceToSingleOrMaster(nextSum);
    };

    const lifePath = reduceToSingleOrMaster(sum);

    const meanings: Record<number, { meaning: string; strengths: string[]; growths: string[]; questions: string[] }> = {
      1: {
        meaning: COPY_VI.numerology.s2,
        strengths: [COPY_VI.numerology.s3, COPY_VI.numerology.s4, COPY_VI.numerology.s5],
        growths: [COPY_VI.numerology.s6, COPY_VI.numerology.s7],
        questions: [COPY_VI.numerology.s8],
      },
      2: {
        meaning: COPY_VI.numerology.s9,
        strengths: [COPY_VI.numerology.s10, COPY_VI.numerology.s11, COPY_VI.numerology.s12],
        growths: [COPY_VI.numerology.s13, COPY_VI.numerology.s14],
        questions: [COPY_VI.numerology.s15],
      },
      3: {
        meaning: COPY_VI.numerology.s16,
        strengths: [COPY_VI.numerology.s17, COPY_VI.numerology.s18, COPY_VI.numerology.s19],
        growths: [COPY_VI.numerology.s20, COPY_VI.numerology.s21],
        questions: [COPY_VI.numerology.s22],
      },
      4: {
        meaning: COPY_VI.numerology.s23,
        strengths: [COPY_VI.numerology.s24, COPY_VI.numerology.s25, COPY_VI.numerology.s26],
        growths: [COPY_VI.numerology.s27, COPY_VI.numerology.s28],
        questions: [COPY_VI.numerology.s29],
      },
      7: {
        meaning: COPY_VI.numerology.s30,
        strengths: [COPY_VI.numerology.s31, COPY_VI.numerology.s32, COPY_VI.numerology.s33],
        growths: [COPY_VI.numerology.s34, COPY_VI.numerology.s35],
        questions: [COPY_VI.numerology.s36],
      },
    };

    const def = meanings[lifePath] || meanings[7];

    setResult({
      birthDate,
      fullName,
      lifePathNumber: lifePath,
      attitudeNumber: 9,
      soulUrgeNumber: 6,
      lifePathMeaningVi: def.meaning,
      strengthsVi: def.strengths,
      growthAreasVi: def.growths,
      reflectionQuestionsVi: def.questions,
      disclaimer: COPY_VI.numerology.s37,
    });
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="border-b border-border pb-4">
        <div className="flex items-center gap-2 text-[var(--sage-800)] text-xs font-semibold mb-1">
          <Compass className="w-4 h-4 text-[var(--sage-800)]" />
          <span>{COPY_VI.numerology.s38}</span>
        </div>
        <h1 className="text-2xl font-extrabold text-ink">{COPY_VI.numerology.s39}</h1>
        <p className="text-xs text-ink-muted mt-1">
          
          {COPY_VI.numerology.s40}
        </p>
      </div>

      {/* Mandatory Disclaimer */}
      <div className="p-4 rounded-2xl bg-[var(--sage-soft)] border border-primary/30 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[var(--sage-800)] flex-shrink-0 mt-0.5" />
        <div className="text-xs text-[var(--sage-800)] leading-relaxed">
          <p className="font-semibold text-[var(--sage-800)] mb-0.5">{COPY_VI.numerology.s41}</p>
          
          {COPY_VI.numerology.s42} <strong>{COPY_VI.numerology.s43}</strong>  {COPY_VI.numerology.s44}
        </div>
      </div>

      {/* Form Input */}
      <div className="astra-card p-6 md:p-8 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-ink-muted font-semibold block mb-1">
              
              {COPY_VI.numerology.s45}
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={COPY_VI.numerology.s46}
                className="w-full bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-ink-muted font-semibold block mb-1">
              
              {COPY_VI.numerology.s47}
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>
        </div>

        <div className="pt-2">
          <button
            onClick={() => calculateLifePath(birthDate)}
            className="w-full py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-accent" />
            <span>{COPY_VI.numerology.s48}</span>
          </button>
        </div>
      </div>

      {/* Results Display */}
      {result && (
        <div className="astra-card p-6 md:p-8 space-y-6 motion-safe:animate-in motion-safe:fade-in duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-border gap-4">
            <div>
              <span className="text-[10px] text-[var(--sage-800)] font-semibold uppercase tracking-wider">
                
                {COPY_VI.numerology.s49} {result.fullName}
              </span>
              <h2 className="text-lg font-bold text-ink mt-0.5">{COPY_VI.numerology.s50}</h2>
            </div>
            <div className="w-16 h-16 rounded-2xl bg-primary/15 border border-primary/40 shadow-sm flex items-center justify-center">
              <div className="w-full h-full flex items-center justify-center text-3xl font-black text-primary">
                {result.lifePathNumber}
              </div>
            </div>
          </div>

          {/* Meaning */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-ink-muted uppercase tracking-wider">{COPY_VI.numerology.s51}</h4>
            <p className="text-xs text-ink leading-relaxed bg-surface-muted p-4 rounded-xl border border-border">
              {result.lifePathMeaningVi}
            </p>
          </div>

          {/* Strengths & Growth Areas */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-surface-muted border border-border space-y-2">
              <h5 className="text-xs font-bold text-[var(--sage-800)]">{COPY_VI.numerology.s52}</h5>
              <ul className="space-y-1 text-xs text-ink-muted">
                {result.strengthsVi.map((s, idx) => (
                  <li key={idx}>• {s}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-xl bg-surface-muted border border-border space-y-2">
              <h5 className="text-xs font-bold text-accent">{COPY_VI.numerology.s53}</h5>
              <ul className="space-y-1 text-xs text-ink-muted">
                {result.growthAreasVi.map((g, idx) => (
                  <li key={idx}>• {g}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Reflection Prompts */}
          <div className="p-4 rounded-xl bg-surface-muted border border-primary/40 space-y-2">
            <h5 className="text-xs font-bold text-[var(--sage-800)]">{COPY_VI.numerology.s54}</h5>
            <p className="text-xs text-ink italic">
              "{result.reflectionQuestionsVi[0]}"
            </p>
          </div>

          <p className="text-[10px] text-ink-muted text-center italic">
            {result.disclaimer}
          </p>
        </div>
      )}
    </div>
  );
}

