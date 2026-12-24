/**
 * IST (Asia/Kolkata) date helpers. India has no DST, so a fixed +05:30 offset
 * is exact and avoids relying on host timezone settings on Vercel/local machines.
 */
export const IST_OFFSET_MS = 330 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

interface IstParts {
  year: number;
  month: number;
  day: number;
}

export function getIstParts(date: Date = new Date()): IstParts {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
  };
}

/** UTC instant corresponding to 00:00:00 IST on the date's IST calendar day. */
export function startOfIstDay(date: Date = new Date()): Date {
  const { year, month, day } = getIstParts(date);
  return new Date(Date.UTC(year, month, day) - IST_OFFSET_MS);
}

/** UTC instant corresponding to 00:00:00 IST on the first day of the date's IST month. */
export function startOfIstMonth(date: Date = new Date()): Date {
  const { year, month } = getIstParts(date);
  return new Date(Date.UTC(year, month, 1) - IST_OFFSET_MS);
}

/** UTC instant corresponding to 00:00:00 IST on the first day of next IST month. */
export function endOfIstMonth(date: Date = new Date()): Date {
  const { year, month } = getIstParts(date);
  return new Date(Date.UTC(year, month + 1, 1) - IST_OFFSET_MS);
}

/** e.g. "December 2026" for the IST calendar month of the given instant. */
export function istMonthLabel(date: Date = new Date()): string {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return new Intl.DateTimeFormat("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(shifted);
}

/** True when both instants fall on the same IST calendar day. */
export function isSameIstDay(a: Date, b: Date): boolean {
  const pa = getIstParts(a);
  const pb = getIstParts(b);
  return pa.year === pb.year && pa.month === pb.month && pa.day === pb.day;
}
