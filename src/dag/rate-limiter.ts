import { RateLimitConfig } from '../types';

interface TokenBucket {
  tokens: number;
  lastRefill: number;
  maxTokens: number;
  refillRate: number;
}

/**
 * Token bucket rate limiter
 * Used by BrandClient to enforce per-step rate limits
 */
export class RateLimiter {
  private buckets: Map<string, TokenBucket> = new Map();

  /**
   * Wait for tokens and acquire
   */
  async acquire(key: string, config: RateLimitConfig): Promise<void> {
    const bucket = this.getBucket(key, config);
    this.refill(bucket);

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return;
    }

    // Calculate wait time
    const tokensNeeded = 1 - bucket.tokens;
    const waitTimeMs = (tokensNeeded / bucket.refillRate) * 1000;

    await this.sleep(waitTimeMs);
    this.refill(bucket);
    bucket.tokens -= 1;
  }

  /**
   * Reset a specific rate limiter
   */
  reset(key: string): void {
    this.buckets.delete(key);
  }

  /**
   * Reset all rate limiters
   */
  resetAll(): void {
    this.buckets.clear();
  }

  private getBucket(key: string, config: RateLimitConfig): TokenBucket {
    let bucket = this.buckets.get(key);

    if (!bucket) {
      bucket = {
        tokens: config.requestsPerSecond,
        lastRefill: Date.now(),
        maxTokens: config.requestsPerSecond,
        refillRate: config.requestsPerSecond,
      };
      this.buckets.set(key, bucket);
    }

    return bucket;
  }

  private refill(bucket: TokenBucket): void {
    const now = Date.now();
    const timePassed = (now - bucket.lastRefill) / 1000;
    const tokensToAdd = timePassed * bucket.refillRate;

    bucket.tokens = Math.min(bucket.maxTokens, bucket.tokens + tokensToAdd);
    bucket.lastRefill = now;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}