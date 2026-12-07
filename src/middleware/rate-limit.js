// Small in-memory rate limiter (per server process). Enough to slow down a single abusive
// visitor; it resets when the app restarts.
export function createRateLimiter({ limit, windowMs }) {
  const hits = new Map(); // key → timestamps of recent hits

  // Forget old entries now and then so the map can't grow without bound.
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, times] of hits) {
      const recent = times.filter((t) => t > cutoff);
      if (recent.length) hits.set(key, recent);
      else hits.delete(key);
    }
  }, windowMs).unref();

  // Records a hit for `key` and returns false once the key is over the limit.
  return function allow(key) {
    const now = Date.now();
    const recent = (hits.get(key) ?? []).filter((t) => t > now - windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    return true;
  };
}

// Shared by the HTML form (/f/<slug>) and the JSON API, so both count toward the same limit:
// 5 submissions per 10 minutes per visitor IP and form.
export const allowFormSubmit = createRateLimiter({ limit: 5, windowMs: 10 * 60 * 1000 });
