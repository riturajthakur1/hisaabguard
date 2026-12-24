/**
 * Lightweight in-memory sliding-window rate limiter.
 * Protects the 1,000 Indus credits from accidental loops (and abuse).
 * Stored on globalThis so Next.js dev hot-reloads keep counting.
 */

export interface RateLimitOptions {
  /** Unique bucket key, e.g. "voice-log:<ip>". */
  key: string;
  /** Max allowed requests inside the window. */
  limit: number;
  /** Sliding window size in milliseconds. */
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the oldest hit leaves the window (0 when allowed). */
  retryAfterSeconds: number;
  resetAt: number;
}

interface RateLimitStore {
  hits: Map<string, number[]>;
}

const globalForRateLimit = globalThis as unknown as { __hgRateLimitStore?: RateLimitStore };
const store: RateLimitStore =
  globalForRateLimit.__hgRateLimitStore ??
  (globalForRateLimit.__hgRateLimitStore = { hits: new Map<string, number[]>() });

const MAX_TRACKED_KEYS = 5_000;

function pruneIfCrowded(now: number, windowMs: number): void {
  if (store.hits.size <= MAX_TRACKED_KEYS) return;
  for (const [key, timestamps] of store.hits) {
    const fresh = timestamps.filter((ts) => ts > now - windowMs);
    if (fresh.length === 0) store.hits.delete(key);
    else store.hits.set(key, fresh);
  }
  // If everything is still fresh (extreme abuse), drop the oldest bucket.
  while (store.hits.size > MAX_TRACKED_KEYS) {
    const oldestKey = store.hits.keys().next().value;
    if (oldestKey === undefined) break;
    store.hits.delete(oldestKey);
  }
}

export function checkRateLimit({ key, limit, windowMs }: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;
  const existing = store.hits.get(key) ?? [];
  const fresh = existing.filter((ts) => ts > windowStart);

  if (fresh.length >= limit) {
    store.hits.set(key, fresh);
    const oldest = fresh[0] ?? now;
    const resetAt = oldest + windowMs;
    return {
      allowed: false,
      limit,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
      resetAt,
    };
  }

  fresh.push(now);
  store.hits.set(key, fresh);
  pruneIfCrowded(now, windowMs);

  return {
    allowed: true,
    limit,
    remaining: Math.max(0, limit - fresh.length),
    retryAfterSeconds: 0,
    resetAt: now + windowMs,
  };
}

/** Best-effort client IP from Vercel/proxy headers; falls back to "unknown". */
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

export function rateLimitKey(bucket: string, request: Request): string {
  return `${bucket}:${getClientIp(request)}`;
}

/** Test-only helper to clear state between checks. */
export function resetRateLimitStore(): void {
  store.hits.clear();
}
