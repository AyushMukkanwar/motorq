"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RateLimiter = void 0;
class RateLimiter {
    constructor() {
        this.buckets = new Map();
    }
    async acquire(key, config) {
        const bucket = this.getBucket(key, config);
        this.refill(bucket);
        if (bucket.tokens >= 1) {
            bucket.tokens -= 1;
            return;
        }
        const tokensNeeded = 1 - bucket.tokens;
        const waitTimeMs = (tokensNeeded / bucket.refillRate) * 1000;
        await this.sleep(waitTimeMs);
        this.refill(bucket);
        bucket.tokens -= 1;
    }
    reset(key) {
        this.buckets.delete(key);
    }
    resetAll() {
        this.buckets.clear();
    }
    getBucket(key, config) {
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
    refill(bucket) {
        const now = Date.now();
        const timePassed = (now - bucket.lastRefill) / 1000;
        const tokensToAdd = timePassed * bucket.refillRate;
        bucket.tokens = Math.min(bucket.maxTokens, bucket.tokens + tokensToAdd);
        bucket.lastRefill = now;
    }
    sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }
}
exports.RateLimiter = RateLimiter;
//# sourceMappingURL=rate-limiter.js.map