interface RateLimitBucket {
  timestamps: number[];
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const globalRateStore = globalThis as unknown as {
  __zyraRateBuckets?: Map<string, RateLimitBucket>;
};

function getBucketMap(): Map<string, RateLimitBucket> {
  if (!globalRateStore.__zyraRateBuckets) {
    globalRateStore.__zyraRateBuckets = new Map();
  }
  return globalRateStore.__zyraRateBuckets;
}

/**
 * Sliding-window in-memory rate limiter for auth and password recovery endpoints.
 */
export function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number,
  nowMs: number = Date.now()
): RateLimitResult {
  const buckets = getBucketMap();
  const cutoff = nowMs - windowMs;
  const existing = buckets.get(key);
  const recent = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (recent.length >= maxAttempts) {
    const oldest = recent[0] ?? nowMs;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - nowMs) / 1000)
    );
    buckets.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  recent.push(nowMs);
  buckets.set(key, { timestamps: recent });

  // Periodically prune stale buckets to prevent unbounded memory growth.
  if (buckets.size > 5000) {
    for (const [bucketKey, bucket] of buckets.entries()) {
      if (bucket.timestamps.every((ts) => ts <= cutoff)) {
        buckets.delete(bucketKey);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - recent.length),
    retryAfterSeconds: 0,
  };
}

export function clearRateLimit(key: string): void {
  getBucketMap().delete(key);
}

export function getClientIpFromHeaders(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}
