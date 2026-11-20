"use client";

import React, { useState } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { TrendingUp, PieChart as PieIcon, Info } from "lucide-react";
import { INITIAL_DASHBOARD_DATA } from "@/lib/mockData";

export function EmotionalTrendCharts() {
  const [range, setRange] = useState<"7d" | "30d">("7d");
  const trendsData = INITIAL_DASHBOARD_DATA.moodTrends;
  const pieData = INITIAL_DASHBOARD_DATA.emotionDistribution;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* 2-column Area Chart: Emotional & Stress Trend */}
      <div className="astra-card p-6 lg:col-span-2 flex flex-col justify-between">
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[#302848] mb-4 gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-[#6457E8]/20 text-[#6457E8]">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#F7F5FF]">Xu hướng Cảm xúc & Căng thẳng</h3>
                <p className="text-[11px] text-[#A6A0BF]">So sánh mức độ tích cực và áp lực trong tuần</p>
              </div>
            </div>

            {/* Filter buttons */}
            <div className="flex items-center gap-1 bg-[#090813] p-1 rounded-lg border border-[#302848]">
              <button
                onClick={() => setRange("7d")}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                  range === "7d" ? "bg-[#211B38] text-[#F7F5FF] border border-[#6457E8]/40" : "text-[#716A8E]"
                }`}
              >
                7 ngày
              </button>
              <button
                onClick={() => setRange("30d")}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                  range === "30d" ? "bg-[#211B38] text-[#F7F5FF] border border-[#6457E8]/40" : "text-[#716A8E]"
                }`}
              >
                30 ngày
              </button>
            </div>
          </div>

          {/* Metric Highlights */}
          <div className="grid grid-cols-3 gap-3 mb-6">
            <div className="p-3 rounded-xl bg-[#090813] border border-[#302848]">
              <span className="text-[10px] text-[#716A8E]">Tâm trạng TB</span>
              <p className="text-lg font-bold text-[#FFCB24] mt-0.5">3.8 / 5.0</p>
              <span className="text-[9px] text-[#10B981]">Khá tích cực</span>
            </div>
            <div className="p-3 rounded-xl bg-[#090813] border border-[#302848]">
              <span className="text-[10px] text-[#716A8E]">Mức độ stress</span>
              <p className="text-lg font-bold text-[#49C8DC] mt-0.5">2.8 / 5.0</p>
              <span className="text-[9px] text-[#10B981]">↓ Giảm 12%</span>
            </div>
            <div className="p-3 rounded-xl bg-[#090813] border border-[#302848]">
              <span className="text-[10px] text-[#716A8E]">Chuỗi check-in</span>
              <p className="text-lg font-bold text-[#6457E8] mt-0.5">7 ngày</p>
              <span className="text-[9px] text-[#A6A0BF]">Liên tục</span>
            </div>
          </div>

          {/* Chart Container */}
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendsData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorMood" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6457E8" stopOpacity={0.6} />
                    <stop offset="95%" stopColor="#6457E8" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="colorStress" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FF4D8D" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#FF4D8D" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="day" stroke="#716A8E" fontSize={11} tickLine={false} />
                <YAxis stroke="#716A8E" fontSize={11} domain={[0, 5]} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#171329",
                    borderColor: "#302848",
                    borderRadius: "12px",
                    color: "#F7F5FF",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="mood"
                  name="Tâm trạng (1-5)"
                  stroke="#6457E8"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#colorMood)"
                />
                <Area
                  type="monotone"
                  dataKey="stress"
                  name="Căng thẳng (1-5)"
                  stroke="#FF4D8D"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  fillOpacity={1}
                  fill="url(#colorStress)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <p className="text-[10px] text-[#716A8E] flex items-center gap-1.5 pt-3 border-t border-[#302848] mt-3">
          <Info className="w-3.5 h-3.5 text-[#49C8DC] flex-shrink-0" />
          <span>Biểu đồ dựa trên điểm danh chủ quan của người dùng, không phải kết luận y khoa.</span>
        </p>
      </div>

      {/* 1-column Donut Chart: Emotion Breakdown */}
      <div className="astra-card p-6 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-[#302848] mb-4">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-[#FFCB24]/20 text-[#FFCB24]">
                <PieIcon className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#F7F5FF]">Phân bổ Cảm xúc</h3>
                <p className="text-[11px] text-[#A6A0BF]">Tỷ lệ chủ đề & trạng thái</p>
              </div>
            </div>
          </div>

          <div className="h-56 w-full flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {pieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} stroke="#171329" strokeWidth={2} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(val: any) => [`${val}%`, "Tỷ lệ"]}
                  contentStyle={{
                    backgroundColor: "#171329",
                    borderColor: "#302848",
                    borderRadius: "12px",
                    color: "#F7F5FF",
                    fontSize: "11px",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          {/* Custom legend */}
          <div className="space-y-1.5 mt-2">
            {pieData.map((item, idx) => (
              <div key={idx} className="flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-[#A6A0BF]">{item.name}</span>
                </div>
                <span className="font-semibold text-[#F7F5FF]">{item.value}%</span>
              </div>
            ))}
          </div>
        </div>

        <div className="pt-3 border-t border-[#302848] mt-3">
          <span className="text-[10px] text-[#716A8E]">Được tổng hợp từ nhật ký & điểm danh gần nhất.</span>
        </div>
      </div>
    </div>
  );
}

