"use client";

import React, { useState } from "react";
import { Smile, CheckCircle, Flame } from "lucide-react";
import { cn } from "@/lib/utils";

interface MoodOption {
  score: number;
  emoji: string;
  label: "rất tệ" | "buồn" | "bình thường" | "tốt" | "tuyệt vời";
  color: string;
}

const MOODS: MoodOption[] = [
  { score: 1, emoji: "🌧️", label: "rất tệ", color: "hover:border-[#FF4D8D]" },
  { score: 2, emoji: "⛅", label: "buồn", color: "hover:border-[#9D4EDD]" },
  { score: 3, emoji: "🌤️", label: "bình thường", color: "hover:border-[#49C8DC]" },
  { score: 4, emoji: "☀️", label: "tốt", color: "hover:border-[#FFCB24]" },
  { score: 5, emoji: "🌟", label: "tuyệt vời", color: "hover:border-[#6457E8]" },
];

export function EmotionalCheckinCard() {
  const [selectedMood, setSelectedMood] = useState<number>(4);
  const [energyLevel, setEnergyLevel] = useState<number>(4);
  const [note, setNote] = useState("");
  const [isSaved, setIsSaved] = useState(false);

  const handleSave = () => {
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
    }, 3500);
  };

  return (
    <div className="astra-card p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-[#302848] mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#6457E8]/20 text-[#6457E8]">
              <Smile className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#F7F5FF]">Điểm danh Cảm xúc hôm nay</h3>
              <p className="text-[11px] text-[#A6A0BF]">Ghi lại tâm trạng để theo dõi biểu đồ cảm xúc</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/40">
            Hằng ngày
          </span>
        </div>

        {/* 5 Mood Emojis */}
        <p className="text-xs text-[#A6A0BF] mb-2 font-medium">1. Tâm trạng hiện tại của bạn:</p>
        <div className="grid grid-cols-5 gap-2 mb-4">
          {MOODS.map((m) => {
            const isSelected = selectedMood === m.score;
            return (
              <button
                key={m.score}
                onClick={() => setSelectedMood(m.score)}
                className={cn(
                  "flex flex-col items-center justify-center p-2.5 rounded-xl border transition-all text-center",
                  isSelected
                    ? "bg-[#211B38] border-[#6457E8] shadow-[0_0_15px_rgba(100,87,232,0.3)] scale-105"
                    : "bg-[#171329] border-[#302848] text-[#A6A0BF] hover:bg-[#211B38]"
                )}
              >
                <span className="text-2xl mb-1">{m.emoji}</span>
                <span className="text-[10px] font-medium capitalize truncate w-full">
                  {m.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Energy Level Slider */}
        <div className="mb-4">
          <div className="flex items-center justify-between text-xs text-[#A6A0BF] mb-1.5 font-medium">
            <span className="flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#FFCB24]" />
              2. Mức năng lượng cơ thể:
            </span>
            <span className="text-[#FFCB24] font-bold">{energyLevel} / 5</span>
          </div>
          <input
            type="range"
            min="1"
            max="5"
            value={energyLevel}
            onChange={(e) => setEnergyLevel(Number(e.target.value))}
            className="w-full accent-[#6457E8] bg-[#090813] h-1.5 rounded-lg cursor-pointer"
          />
          <div className="flex justify-between text-[9px] text-[#716A8E] mt-1">
            <span>Kiệt sức (1)</span>
            <span>Ổn định (3)</span>
            <span>Tràn đầy năng lượng (5)</span>
          </div>
        </div>

        {/* Note field */}
        <div className="mb-4">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi chú nhanh: Điều gì đang diễn ra với bạn? (Tùy chọn)"
            className="w-full bg-[#090813] border border-[#302848] rounded-xl px-3 py-2 text-xs text-[#F7F5FF] placeholder-[#716A8E] focus:outline-none focus:border-[#6457E8]"
          />
        </div>
      </div>

      <div>
        <button
          onClick={handleSave}
          disabled={isSaved}
          className={cn(
            "w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all",
            isSaved
              ? "bg-[#10B981] text-white"
              : "gradient-btn-primary"
          )}
        >
          {isSaved ? (
            <>
              <CheckCircle className="w-4 h-4" />
              <span>Đã lưu cảm xúc hôm nay!</span>
            </>
          ) : (
            <span>Lưu điểm danh cảm xúc</span>
          )}
        </button>
      </div>
    </div>
  );
}

