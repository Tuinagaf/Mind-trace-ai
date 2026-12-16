"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import { ApiError } from "@/lib/apiClient";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { COPY_VI } from "../../../../shared/copy/vi";
import { DailyMoodPoint, getDailyMoodRange } from "./companionApi";
import { DeepQuestionsSection } from "./DeepQuestionsSection";

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toIsoDate(d);
}

function parseIsoDayMs(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

const CHART_WIDTH = 640;
const CHART_HEIGHT = 220;
const PAD_LEFT = 40;
const PAD_RIGHT = 20;
const PAD_TOP = 18;
const PAD_BOTTOM = 32;

export function MoodChartPanel() {
  const copy = COPY_VI.companion.mood;
  const [fromDate, setFromDate] = useState<string>(() => daysAgoIso(29));
  const [toDate, setToDate] = useState<string>(() => toIsoDate(new Date()));
  const [points, setPoints] = useState<DailyMoodPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMood = useCallback(async (from: string, to: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await getDailyMoodRange(from, to);
      setPoints(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : COPY_VI.companion.chat.genericError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (fromDate && toDate && fromDate <= toDate) {
      void loadMood(fromDate, toDate);
    }
  }, [fromDate, toDate, loadMood]);

  const applyPreset = (days: number) => {
    setFromDate(daysAgoIso(days - 1));
    setToDate(toIsoDate(new Date()));
  };

  const plottedPoints = useMemo(() => {
    if (points.length === 0) return [];
    const minMs = parseIsoDayMs(fromDate);
    const maxMs = parseIsoDayMs(toDate);
    const spanMs = Math.max(maxMs - minMs, 24 * 60 * 60 * 1000);
    const plotW = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
    const plotH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

    return points
      .filter((pt) => typeof pt.label === "number" && pt.label >= 1 && pt.label <= 5)
      .map((pt) => {
        const ms = parseIsoDayMs(pt.day);
        const ratioX = Math.max(0, Math.min(1, (ms - minMs) / spanMs));
        const x = PAD_LEFT + ratioX * plotW;
        const clampedLabel = Math.max(1, Math.min(5, Math.round(pt.label)));
        const ratioY = (clampedLabel - 1) / 4;
        const y = PAD_TOP + (1 - ratioY) * plotH;
        return { ...pt, clampedLabel, x, y };
      });
  }, [points, fromDate, toDate]);

  const polylineAttr = useMemo(() => {
    if (plottedPoints.length < 2) return "";
    return plottedPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  }, [plottedPoints]);

  const popularTopics = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pt of points) {
      for (const topic of pt.topics || []) {
        const key = String(topic).trim();
        if (!key) continue;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12);
  }, [points]);

  const scaleLabels = copy.scaleLabels as Record<number, string>;

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto p-4 astra-card">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <h3 className="text-base font-bold text-ink">{copy.title}</h3>
          <p className="text-xs text-ink-muted mt-1">{copy.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: copy.range7, days: 7 },
            { label: copy.range30, days: 30 },
            { label: copy.range90, days: 90 },
          ].map((preset) => (
            <button
              key={preset.days}
              type="button"
              onClick={() => applyPreset(preset.days)}
              className="min-h-[34px] px-3 py-1 rounded-xl border border-border bg-surface text-xs font-medium text-ink hover:bg-surface-muted transition-colors motion-reduce:transition-none"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="flex items-center gap-1.5 text-ink-muted">
          <span>{copy.fromLabel}</span>
          <input
            type="date"
            value={fromDate}
            max={toDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-ink"
          />
        </label>
        <label className="flex items-center gap-1.5 text-ink-muted">
          <span>{copy.toLabel}</span>
          <input
            type="date"
            value={toDate}
            min={fromDate}
            onChange={(e) => setToDate(e.target.value)}
            className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs text-ink"
          />
        </label>
      </div>

      {error && (
        <p role="alert" className="text-xs text-accent">
          {error}
        </p>
      )}

      {loading ? (
        <LoadingSkeleton lines={4} />
      ) : plottedPoints.length === 0 ? (
        <EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
      ) : (
        <>
          <div className="rounded-2xl border border-border bg-surface p-3 overflow-x-auto">
            <svg
              viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
              className="min-w-[460px] sm:min-w-0 w-full h-auto aspect-[640/220] text-ink"
              role="img"
              aria-label={copy.title}
            >
              {[1, 2, 3, 4, 5].map((lvl) => {
                const plotH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;
                const y = PAD_TOP + (1 - (lvl - 1) / 4) * plotH;
                return (
                  <g key={lvl}>
                    <line
                      x1={PAD_LEFT}
                      x2={CHART_WIDTH - PAD_RIGHT}
                      y1={y}
                      y2={y}
                      className="stroke-border"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={PAD_LEFT - 10}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-current text-ink-muted text-[11px]"
                    >
                      {lvl}
                    </text>
                  </g>
                );
              })}

              {polylineAttr && (
                <polyline
                  fill="none"
                  points={polylineAttr}
                  className="stroke-primary"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {plottedPoints.map((pt) => (
                <g key={pt.day}>
                  <circle
                    data-testid="mood-point"
                    cx={pt.x}
                    cy={pt.y}
                    r={5}
                    className="fill-primary stroke-surface"
                    strokeWidth={2}
                  >
                    <title>
                      {`${pt.day}: ${pt.clampedLabel}/5 (${scaleLabels[pt.clampedLabel] || ""}) • ${pt.session_count} ${copy.sessionsSuffix}`}
                    </title>
                  </circle>
                </g>
              ))}

              <text
                x={PAD_LEFT}
                y={CHART_HEIGHT - 8}
                textAnchor="start"
                className="fill-current text-ink-muted text-[10px]"
              >
                {fromDate}
              </text>
              <text
                x={CHART_WIDTH - PAD_RIGHT}
                y={CHART_HEIGHT - 8}
                textAnchor="end"
                className="fill-current text-ink-muted text-[10px]"
              >
                {toDate}
              </text>
            </svg>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {plottedPoints.slice(-6).reverse().map((pt) => (
              <div
                key={pt.day}
                className="rounded-xl border border-border bg-surface px-3 py-2 flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-medium text-ink">{pt.day}</span>
                <span className="text-ink-muted">
                  Mức {pt.clampedLabel}/5 • {scaleLabels[pt.clampedLabel] || ""} ({pt.session_count}{" "}
                  {copy.sessionsSuffix})
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="rounded-2xl border border-border bg-surface p-3.5 space-y-2">
        <h4 className="text-xs font-bold text-ink">{copy.topicsTitle}</h4>
        {popularTopics.length === 0 ? (
          <p className="text-xs text-ink-muted">{copy.topicsEmpty}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {popularTopics.map(([topic, count]) => (
              <span
                key={topic}
                className="px-2.5 py-1 rounded-full bg-surface-muted border border-border text-xs text-ink"
              >
                {topic} ({count})
              </span>
            ))}
          </div>
        )}
      </div>

      <DeepQuestionsSection />

      <p className="text-[11px] text-ink-muted">{copy.nonDiagnosisNote}</p>
    </div>
  );
}
