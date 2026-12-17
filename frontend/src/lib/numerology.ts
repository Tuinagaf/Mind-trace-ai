export type NumerologyCoreNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 11 | 22 | 33;

export interface ReductionStep {
  expression: string;
  result: number;
}

export interface BirthChartCell {
  digit: number;
  count: number;
  display: string | null;
}

export interface NumerologyCalculation {
  birthDate: string;
  fullName: string;
  lifePathNumber: NumerologyCoreNumber;
  isMasterLifePath: boolean;
  digitSumExpression: string;
  initialTotal: number;
  reductionSteps: ReductionStep[];
  destinyNumber: NumerologyCoreNumber | null;
  soulUrgeNumber: NumerologyCoreNumber | null;
  personalityNumber: NumerologyCoreNumber | null;
  birthChartCells: BirthChartCell[];
  presentDigits: number[];
  missingDigits: number[];
}

const PYTHAGOREAN_MAP: Record<string, number> = {
  A: 1, J: 1, S: 1,
  B: 2, K: 2, T: 2,
  C: 3, L: 3, U: 3,
  D: 4, M: 4, V: 4,
  E: 5, N: 5, W: 5,
  F: 6, O: 6, X: 6,
  G: 7, P: 7, Y: 7,
  H: 8, Q: 8, Z: 8,
  I: 9, R: 9,
};

const STRICT_VOWELS = new Set(["A", "E", "I", "O", "U"]);
const MASTER_NUMBERS = new Set([11, 22, 33]);
const BIRTH_CHART_ORDER = [3, 6, 9, 2, 5, 8, 1, 4, 7] as const;

export function normalizeVietnameseLetters(input: string): string {
  return input
    .replace(/[đĐ]/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

export function reducePythagorean(value: number): NumerologyCoreNumber {
  let n = Math.max(0, Math.floor(value));
  while (n > 9 && !MASTER_NUMBERS.has(n)) {
    n = String(n)
      .split("")
      .reduce((acc, ch) => acc + Number(ch), 0);
  }
  if (n === 0) return 1;
  return n as NumerologyCoreNumber;
}

function isVowelAt(letters: string, index: number): boolean {
  const ch = letters[index];
  if (STRICT_VOWELS.has(ch)) return true;
  if (ch !== "Y") return false;
  const prev = index > 0 ? letters[index - 1] : "";
  const next = index < letters.length - 1 ? letters[index + 1] : "";
  return !STRICT_VOWELS.has(prev) && !STRICT_VOWELS.has(next);
}

export interface VipNumerologyReport {
  targetYear: number;
  birthdayNumber: NumerologyCoreNumber;
  birthdayFormula: string;
  personalYearNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  personalYearFormula: string;
}

export function reduceSingleDigit(value: number): 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 {
  let n = Math.max(0, Math.floor(value));
  while (n > 9) {
    n = String(n)
      .split("")
      .reduce((acc, ch) => acc + Number(ch), 0);
  }
  if (n === 0) return 1;
  return n as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
}

export function calculateVipNumerology(
  birthDate: string,
  targetYear: number
): VipNumerologyReport {
  const parts = birthDate.split("-");
  const monthStr = parts[1] ?? "01";
  const dayStr = parts[2] ?? "01";

  const dayDigits = dayStr.replace(/\D/g, "").split("").map(Number);
  const dayRaw = Number(dayStr) || 1;
  const birthdayNumber = reducePythagorean(dayRaw);
  const birthdayFormula =
    dayDigits.length > 1 && dayRaw !== birthdayNumber
      ? `${dayDigits.join(" + ")} = ${birthdayNumber}`
      : `${dayRaw} = ${birthdayNumber}`;

  const yearStr = String(targetYear);
  const pyDigits = `${dayStr}${monthStr}${yearStr}`
    .replace(/\D/g, "")
    .split("")
    .map(Number);
  const pySum = pyDigits.reduce((acc, d) => acc + d, 0);
  const personalYearNumber = reduceSingleDigit(pySum);
  const personalYearFormula =
    pySum > 9
      ? `${pyDigits.join(" + ")} = ${pySum} → ${personalYearNumber}`
      : `${pyDigits.join(" + ")} = ${personalYearNumber}`;

  return {
    targetYear,
    birthdayNumber,
    birthdayFormula,
    personalYearNumber,
    personalYearFormula,
  };
}

export function calculateNumerologyProfile(
  fullName: string,
  birthDate: string
): NumerologyCalculation {
  const trimmedName = fullName.trim();
  const digits = birthDate
    .replace(/\D/g, "")
    .split("")
    .map(Number)
    .filter((d) => !Number.isNaN(d));

  const initialTotal = digits.reduce((acc, d) => acc + d, 0);
  const digitSumExpression = `${digits.join(" + ")} = ${initialTotal}`;

  const reductionSteps: ReductionStep[] = [];
  let current = initialTotal;
  while (current > 9 && !MASTER_NUMBERS.has(current)) {
    const parts = String(current).split("").map(Number);
    const next = parts.reduce((acc, d) => acc + d, 0);
    reductionSteps.push({
      expression: `${parts.join(" + ")} = ${next}`,
      result: next,
    });
    current = next;
  }

  const lifePathNumber = (current === 0 ? 1 : current) as NumerologyCoreNumber;
  const isMasterLifePath = MASTER_NUMBERS.has(lifePathNumber);

  // Name-derived numbers (Destiny, Soul Urge, Personality)
  const letters = normalizeVietnameseLetters(trimmedName);
  let destinyNumber: NumerologyCoreNumber | null = null;
  let soulUrgeNumber: NumerologyCoreNumber | null = null;
  let personalityNumber: NumerologyCoreNumber | null = null;

  if (letters.length > 0) {
    let allSum = 0;
    let vowelSum = 0;
    let consonantSum = 0;

    for (let i = 0; i < letters.length; i += 1) {
      const val = PYTHAGOREAN_MAP[letters[i]] ?? 0;
      allSum += val;
      if (isVowelAt(letters, i)) {
        vowelSum += val;
      } else {
        consonantSum += val;
      }
    }

    destinyNumber = allSum > 0 ? reducePythagorean(allSum) : null;
    soulUrgeNumber = vowelSum > 0 ? reducePythagorean(vowelSum) : null;
    personalityNumber = consonantSum > 0 ? reducePythagorean(consonantSum) : null;
  }

  // Birth Chart 1–9 (excluding 0)
  const counts: Record<number, number> = {
    1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0,
  };
  for (const d of digits) {
    if (d >= 1 && d <= 9) {
      counts[d] += 1;
    }
  }

  const birthChartCells: BirthChartCell[] = BIRTH_CHART_ORDER.map((digit) => ({
    digit,
    count: counts[digit],
    display: counts[digit] > 0 ? String(digit).repeat(counts[digit]) : null,
  }));

  const presentDigits: number[] = [];
  const missingDigits: number[] = [];
  for (let d = 1; d <= 9; d += 1) {
    if (counts[d] > 0) presentDigits.push(d);
    else missingDigits.push(d);
  }

  return {
    birthDate,
    fullName: trimmedName,
    lifePathNumber,
    isMasterLifePath,
    digitSumExpression,
    initialTotal,
    reductionSteps,
    destinyNumber,
    soulUrgeNumber,
    personalityNumber,
    birthChartCells,
    presentDigits,
    missingDigits,
  };
}
