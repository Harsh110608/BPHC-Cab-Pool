export type ProgramCode = 'f' | 'h' | 'p' | 'other';

export interface ParsedEmailAcademicInfo {
  programCode: 'f' | 'h' | 'p';
  admissionYear: number;
  sourcePrefix: string;
}

export interface AcademicYearInfo {
  yearRank: number;
  yearLabel: string;
}

export type ManualYearChoice = '1' | '2' | '3' | '4' | '5' | 'pg' | 'phd';

const istDatePartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Extracts current year and 1-indexed month in Asia/Kolkata (IST). */
export function getIstYearMonth(referenceDate: Date = new Date()): {
  istYear: number;
  istMonth: number;
} {
  const parts = istDatePartsFormatter.formatToParts(referenceDate);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    istYear: Number(map.year),
    istMonth: Number(map.month),
  };
}

/** Academic year rolls over every August 1st (month 8 in 1-indexed months). */
export function getAcademicStartYear(referenceDate: Date = new Date()): number {
  const { istYear, istMonth } = getIstYearMonth(referenceDate);
  return istMonth >= 8 ? istYear : istYear - 1;
}

/**
 * Inspects the first 5 characters of an email (e.g., f2026xxxx@hyderabad.bits-pilani.ac.in)
 * matching /^([fhp])(\d{4})/i.
 */
export function parseEmailAcademicInfo(
  email: string | null | undefined
): ParsedEmailAcademicInfo | null {
  if (!email) return null;
  const localPart = email.trim().split('@')[0] ?? '';
  const firstFive = localPart.slice(0, 5);
  const match = /^([fhp])(\d{4})$/i.exec(firstFive);
  if (!match) return null;

  const programCode = match[1].toLowerCase() as 'f' | 'h' | 'p';
  const admissionYear = Number(match[2]);
  if (!Number.isInteger(admissionYear) || admissionYear < 2000 || admissionYear > 2100) {
    return null;
  }

  return {
    programCode,
    admissionYear,
    sourcePrefix: firstFive.toUpperCase(),
  };
}

/** Dynamically computes live year_rank and year_label from admission_year + program_code. */
export function computeAcademicYearInfo(
  programCode: ProgramCode | string,
  admissionYear: number,
  referenceDate: Date = new Date()
): AcademicYearInfo {
  const code = programCode.toLowerCase();

  if (code === 'h') {
    return { yearRank: 6, yearLabel: 'PG / M.E.' };
  }
  if (code === 'p') {
    return { yearRank: 7, yearLabel: 'PhD' };
  }

  const academicStartYear = getAcademicStartYear(referenceDate);
  const rawRank = academicStartYear - admissionYear + 1;
  const yearRank = Math.min(5, Math.max(1, rawRank));

  const labels: Record<number, string> = {
    1: '1st Year',
    2: '2nd Year',
    3: '3rd Year',
    4: '4th Year',
    5: '5th Year',
  };

  return {
    yearRank,
    yearLabel: labels[yearRank] ?? '1st Year',
  };
}

/** Converts a fallback dropdown selection into admission_year + program_code for August roll-up. */
export function manualYearChoiceToBatch(
  choice: ManualYearChoice,
  referenceDate: Date = new Date()
): { programCode: 'f' | 'h' | 'p'; admissionYear: number } {
  const academicStartYear = getAcademicStartYear(referenceDate);

  if (choice === 'pg') {
    return { programCode: 'h', admissionYear: academicStartYear };
  }
  if (choice === 'phd') {
    return { programCode: 'p', admissionYear: academicStartYear };
  }

  const numericYear = Number(choice);
  return {
    programCode: 'f',
    admissionYear: academicStartYear - numericYear + 1,
  };
}
