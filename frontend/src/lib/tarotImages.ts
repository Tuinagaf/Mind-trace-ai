export interface TarotImageLookupInput {
  id?: number;
  code?: string;
  arcana_type?: string;
  arcana?: string;
  suit?: string | null;
  rank_number?: number;
  number?: number;
  imageUrl?: string;
}

const RWS_BASE_URL =
  "https://cdn.jsdelivr.net/gh/seven102161/elaine-tarot-cards@main/cards";

const SUIT_PREFIX_MAP: Record<string, string> = {
  CUPS: "cu",
  WANDS: "wa",
  SWORDS: "sw",
  PENTACLES: "pe",
};

function getMinorRankSuffix(rank: number): string | null {
  if (rank === 1) return "ac";
  if (rank >= 2 && rank <= 10) return String(rank).padStart(2, "0");
  if (rank === 11) return "pa";
  if (rank === 12) return "kn";
  if (rank === 13) return "qu";
  if (rank === 14) return "ki";
  return null;
}

/**
 * Resolve public-domain Rider-Waite-Smith (1909) Tarot artwork URL for any of the 78 standard cards.
 */
export function getOriginalTarotImageUrl(
  card: TarotImageLookupInput | null | undefined
): string | null {
  if (!card) return null;
  if (card.imageUrl && card.imageUrl.trim().length > 0) {
    return card.imageUrl.trim();
  }

  const code = (card.code || "").toLowerCase();

  // 1. Parse Major Arcana from code (e.g. major_00_the_fool .. major_21_the_world)
  const majorMatch = code.match(/^major_(\d{2})_/);
  if (majorMatch) {
    return `${RWS_BASE_URL}/ar${majorMatch[1]}.jpg`;
  }

  // 2. Parse Minor Arcana from code (e.g. minor_cups_01_ace .. minor_wands_14_king)
  const minorMatch = code.match(/^minor_(cups|wands|swords|pentacles)_(\d{2})_/);
  if (minorMatch) {
    const suitPrefix = SUIT_PREFIX_MAP[minorMatch[1].toUpperCase()];
    const rankNum = Number(minorMatch[2]);
    const rankSuffix = getMinorRankSuffix(rankNum);
    if (suitPrefix && rankSuffix) {
      return `${RWS_BASE_URL}/${suitPrefix}${rankSuffix}.jpg`;
    }
  }

  // 3. Fallback using arcana_type + suit + rank_number
  const suitUpper = (card.suit || "").toUpperCase();
  const rank = card.rank_number ?? card.number ?? card.id;
  const isMajor =
    (card.arcana_type || "").toUpperCase() === "MAJOR" ||
    (card.arcana || "").toLowerCase() === "major" ||
    (!suitUpper && typeof rank === "number" && rank >= 0 && rank <= 21);

  if (isMajor && typeof rank === "number" && rank >= 0 && rank <= 21) {
    return `${RWS_BASE_URL}/ar${String(rank).padStart(2, "0")}.jpg`;
  }

  if (suitUpper && SUIT_PREFIX_MAP[suitUpper] && typeof rank === "number") {
    const rankSuffix = getMinorRankSuffix(rank);
    if (rankSuffix) {
      return `${RWS_BASE_URL}/${SUIT_PREFIX_MAP[suitUpper]}${rankSuffix}.jpg`;
    }
  }

  return null;
}
