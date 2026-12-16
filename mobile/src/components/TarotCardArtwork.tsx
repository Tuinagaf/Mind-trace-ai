import React from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  Ellipse,
  G,
  Line,
  Path,
  Polygon,
  Rect,
  Text as SvgText,
} from "react-native-svg";

export interface MobileTarotCardData {
  id?: number;
  code?: string;
  name_en?: string;
  name_vi?: string;
  short_name_vi?: string;
  arcana_type?: string;
  suit?: string | null;
  rank_number?: number;
  rank_label?: string;
  element?: string;
  is_reversed?: boolean;
}

const ROMAN = [
  "0", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X",
  "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX", "XXI",
];

type SuitKey = "CUPS" | "WANDS" | "SWORDS" | "PENTACLES";

function resolveSuit(suit?: string | null, code?: string): SuitKey | null {
  const s = (suit || "").toUpperCase();
  if (s === "CUPS" || s === "WANDS" || s === "SWORDS" || s === "PENTACLES") return s;
  const c = (code || "").toLowerCase();
  if (c.includes("cups")) return "CUPS";
  if (c.includes("wands")) return "WANDS";
  if (c.includes("swords")) return "SWORDS";
  if (c.includes("pentacles")) return "PENTACLES";
  return null;
}

function getSuitPalette(suit: SuitKey | null, element?: string) {
  if (suit === "CUPS" || element === "Nước") {
    return { accent: "#3B82A6", soft: "#E2F1F8", gold: "#C98A6B", ink: "#1E3A4C" };
  }
  if (suit === "WANDS" || element === "Lửa") {
    return { accent: "#C97A4B", soft: "#FAEDE4", gold: "#D49B54", ink: "#4A2C1D" };
  }
  if (suit === "SWORDS" || element === "Khí") {
    return { accent: "#5A739A", soft: "#EBF0F7", gold: "#8CA6C9", ink: "#25344A" };
  }
  return { accent: "#326F65", soft: "#E4F1EC", gold: "#B89356", ink: "#1F3B36" };
}

const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[110, 158]],
  2: [[110, 120], [110, 196]],
  3: [[110, 108], [82, 190], [138, 190]],
  4: [[80, 120], [140, 120], [80, 194], [140, 194]],
  5: [[78, 114], [142, 114], [110, 158], [78, 202], [142, 202]],
  6: [[78, 112], [142, 112], [78, 158], [142, 158], [78, 204], [142, 204]],
  7: [[78, 106], [142, 106], [110, 134], [78, 166], [142, 166], [78, 208], [142, 208]],
  8: [[78, 102], [142, 102], [78, 140], [142, 140], [78, 178], [142, 178], [78, 214], [142, 214]],
  9: [
    [72, 108], [110, 108], [148, 108],
    [72, 158], [110, 158], [148, 158],
    [72, 208], [110, 208], [148, 208],
  ],
  10: [
    [110, 96],
    [76, 126], [144, 126],
    [76, 160], [110, 160], [144, 160],
    [76, 194], [144, 194],
    [90, 224], [130, 224],
  ],
};

function MobileSuitGlyph({
  suit,
  cx,
  cy,
  scale = 1,
  accent,
  gold,
}: {
  suit: SuitKey;
  cx: number;
  cy: number;
  scale?: number;
  accent: string;
  gold: string;
}) {
  return (
    <G transform={`translate(${cx}, ${cy}) scale(${scale})`}>
      {suit === "CUPS" && (
        <G>
          <Path
            d="M-12,-14 C-12,-2 -8,4 0,6 C8,4 12,-2 12,-14 Z"
            fill={accent}
            fillOpacity={0.18}
            stroke={accent}
            strokeWidth={2}
          />
          <Line x1={0} y1={6} x2={0} y2={15} stroke={accent} strokeWidth={2.2} />
          <Line x1={-8} y1={15} x2={8} y2={15} stroke={gold} strokeWidth={2.4} />
        </G>
      )}
      {suit === "WANDS" && (
        <G>
          <Line x1={0} y1={16} x2={0} y2={-11} stroke={accent} strokeWidth={3} />
          <Path d="M0,-16 C4,-11 3,-6 0,-4 C-3,-6 -4,-11 0,-16 Z" fill={gold} stroke={accent} strokeWidth={1.3} />
        </G>
      )}
      {suit === "SWORDS" && (
        <G>
          <Line x1={0} y1={-17} x2={0} y2={15} stroke={accent} strokeWidth={2.3} />
          <Polygon points="0,-19 -3.5,-11 3.5,-11" fill={accent} />
          <Path d="M-10,6 Q0,10 10,6" fill="none" stroke={gold} strokeWidth={2.2} />
        </G>
      )}
      {suit === "PENTACLES" && (
        <G>
          <Circle cx={0} cy={0} r={14} fill={gold} fillOpacity={0.16} stroke={accent} strokeWidth={2} />
          <Polygon
            points="0,-10 2.9,-3.2 10,-3.2 4.3,1.2 6.4,8.2 0,4 -6.4,8.2 -4.3,1.2 -10,-3.2 -2.9,-3.2"
            fill="none"
            stroke={gold}
            strokeWidth={1.6}
          />
        </G>
      )}
    </G>
  );
}

export function TarotCardArtwork({
  card,
  width = 188,
  height = 288,
}: {
  card: MobileTarotCardData | null;
  width?: number;
  height?: number;
}) {
  if (!card) {
    return (
      <View style={[styles.wrap, { width, height, backgroundColor: "#DCEDE6" }]}>
        <Svg width={width} height={height} viewBox="0 0 220 340">
          <Rect x={0} y={0} width={220} height={340} rx={16} fill="#DCEDE6" />
          <Rect x={12} y={12} width={196} height={316} rx={12} fill="none" stroke="#326F65" strokeWidth={1.6} />
          <Circle cx={110} cy={160} r={48} fill="#FFFFFF" fillOpacity={0.7} stroke="#326F65" strokeWidth={1.8} />
          <Polygon
            points="110,114 118,150 154,160 118,170 110,206 102,170 66,160 102,150"
            fill="#326F65"
            fillOpacity={0.25}
            stroke="#326F65"
            strokeWidth={1.8}
          />
        </Svg>
      </View>
    );
  }

  const code = (card.code || "").toLowerCase();
  const suit = resolveSuit(card.suit, code);
  const rank = card.rank_number ?? card.id ?? 0;
  const isMajor = (card.arcana_type || "").toUpperCase() === "MAJOR" || (!suit && rank <= 21);
  const isReversed = Boolean(card.is_reversed);
  const palette = getSuitPalette(suit, card.element);
  const rankDisplay = isMajor
    ? ROMAN[rank] ?? String(rank)
    : card.rank_label || (rank === 1 ? "ACE" : rank === 11 ? "PAGE" : rank === 12 ? "KNIGHT" : rank === 13 ? "QUEEN" : rank === 14 ? "KING" : String(rank));
  const titleVi = card.short_name_vi || card.name_vi || "Chiêm nghiệm";
  const titleEn = card.name_en || "";
  const pips = !isMajor && suit && rank >= 1 && rank <= 10 ? PIP_LAYOUTS[rank] || [[110, 158]] : [];

  return (
    <View style={[styles.wrap, { width, height, borderColor: palette.accent }]}>
      <Svg width={width} height={height} viewBox="0 0 220 340">
        <Rect x={0} y={0} width={220} height={340} rx={14} fill={palette.soft} />
        <Rect x={10} y={10} width={200} height={320} rx={10} fill="none" stroke={palette.accent} strokeOpacity={0.5} strokeWidth={1.6} />
        <Rect x={72} y={24} width={76} height={22} rx={11} fill="#FFFFFF" stroke={palette.gold} strokeWidth={1.2} />
        <SvgText x={110} y={39} textAnchor="middle" fontSize={11} fontWeight="800" fill={palette.ink}>
          {rankDisplay}
        </SvgText>

        <G transform={isReversed ? "rotate(180 110 158)" : undefined}>
          <Circle cx={110} cy={158} r={62} fill="#FFFFFF" fillOpacity={0.62} />
          {isMajor ? (
            <G>
              <Ellipse cx={110} cy={158} rx={36} ry={50} fill={palette.accent} fillOpacity={0.12} stroke={palette.accent} strokeWidth={2} />
              <Polygon
                points="110,118 118,148 148,158 118,168 110,198 102,168 72,158 102,148"
                fill={palette.gold}
                fillOpacity={0.35}
                stroke={palette.gold}
                strokeWidth={1.8}
              />
              <Circle cx={110} cy={158} r={8} fill={palette.accent} />
            </G>
          ) : suit && rank >= 11 ? (
            <G>
              <Path d="M62,212 L62,138 A48,48 0 0,1 158,138 L158,212 Z" fill={palette.accent} fillOpacity={0.08} stroke={palette.gold} strokeWidth={1.8} />
              <Path d="M88,116 L96,100 L110,110 L124,100 L132,116 Z" fill={palette.gold} stroke={palette.accent} strokeWidth={1.5} />
              <MobileSuitGlyph suit={suit} cx={110} cy={168} scale={1.9} accent={palette.accent} gold={palette.gold} />
            </G>
          ) : suit ? (
            <G>
              {pips.map(([px, py], i) => (
                <MobileSuitGlyph
                  key={i}
                  suit={suit}
                  cx={px}
                  cy={py}
                  scale={rank === 1 ? 2.1 : rank <= 4 ? 1.15 : rank <= 7 ? 0.92 : 0.78}
                  accent={palette.accent}
                  gold={palette.gold}
                />
              ))}
            </G>
          ) : null}
        </G>

        <Rect x={24} y={266} width={172} height={46} rx={10} fill="#FFFFFF" stroke={palette.accent} strokeOpacity={0.4} strokeWidth={1.2} />
        <SvgText x={110} y={286} textAnchor="middle" fontSize={12.5} fontWeight="800" fill={palette.ink}>
          {titleVi.length > 21 ? `${titleVi.slice(0, 20)}…` : titleVi}
        </SvgText>
        <SvgText x={110} y={302} textAnchor="middle" fontSize={9.5} fontWeight="600" fill={palette.accent}>
          {titleEn}
        </SvgText>
      </Svg>
      {isReversed ? (
        <View style={styles.revBadge}>
          <Text style={styles.revBadgeText}>NGƯỢC</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 16,
    borderWidth: 1.5,
    overflow: "hidden",
    position: "relative",
  },
  revBadge: {
    position: "absolute",
    top: 8,
    right: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "#C97A4B",
  },
  revBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "900",
  },
});
