'use strict';

// Fixed-window counter kept in memory. Enough for a single server process;
// a multi-instance deployment would need a shared store such as Redis.
function createRateLimiter({ windowMs, max }) {
  const buckets = new Map();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, windowMs);
  sweep.unref();

  return {
    // Counts one attempt. Returns 0 if allowed, otherwise seconds to wait.
    consume(key) {
      const now = Date.now();
      let bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        bucket = { count: 0, resetAt: now + windowMs };
        buckets.set(key, bucket);
      }
      bucket.count += 1;
      return bucket.count > max ? Math.ceil((bucket.resetAt - now) / 1000) : 0;
    },
    reset(key) {
      buckets.delete(key);
    },
  };
}

module.exports = { createRateLimiter };
