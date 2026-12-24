import { DAY_MS, getIstParts, isSameIstDay } from "./ist";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

/** Format rupees with Indian digit grouping, e.g. 240 -> "₹240", 123456 -> "₹1,23,456". */
export function formatInr(amount: number): string {
  if (!Number.isFinite(amount)) return "₹—";
  const rounded = Math.round(amount * 100) / 100;
  return inrFormatter.format(rounded);
}

/** Timer display: milliseconds -> "mm:ss". */
export function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

const timeFormatter = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});

const dayMonthFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Kolkata",
});

const dayMonthYearFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

/**
 * Human-friendly IST timestamp, e.g. "Today, 2:30 pm", "Yesterday, 9:05 am",
 * "24 Dec, 8:10 pm" or "24 Dec 2025, 8:10 pm".
 */
export function formatIstTimestamp(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const time = timeFormatter.format(date);
  if (isSameIstDay(date, now)) return `Today, ${time}`;
  if (isSameIstDay(date, new Date(now.getTime() - DAY_MS))) return `Yesterday, ${time}`;

  const dateParts = getIstParts(date);
  const nowParts = getIstParts(now);
  const sameYear = dateParts.year === nowParts.year;
  const day = sameYear ? dayMonthFormatter.format(date) : dayMonthYearFormatter.format(date);
  return `${day}, ${time}`;
}
