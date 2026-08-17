"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RateLimiterService = void 0;
const common_1 = require("@nestjs/common");
let RateLimiterService = class RateLimiterService {
    constructor() {
        this.buckets = new Map();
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
    refillBucket(bucket) {
        const now = Date.now();
        const timePassed = (now - bucket.lastRefill) / 1000;
        const tokensToAdd = timePassed * bucket.refillRate;
        bucket.tokens = Math.min(bucket.maxTokens, bucket.tokens + tokensToAdd);
        bucket.lastRefill = now;
    }
    async acquire(key, config) {
        const bucket = this.getBucket(key, config);
        this.refillBucket(bucket);
        if (bucket.tokens >= 1) {
            bucket.tokens -= 1;
            return true;
        }
        return false;
    }
    async waitForTokens(key, config) {
        const bucket = this.getBucket(key, config);
        this.refillBucket(bucket);
        if (bucket.tokens >= 1) {
            bucket.tokens -= 1;
            return 0;
        }
        const tokensNeeded = 1 - bucket.tokens;
        const waitTimeMs = (tokensNeeded / bucket.refillRate) * 1000;
        await this.sleep(waitTimeMs);
        this.refillBucket(bucket);
        bucket.tokens -= 1;
        return waitTimeMs;
    }
    async processWithRateLimit(items, batchSize, config, processor) {
        const results = [];
        const batches = [];
        for (let i = 0; i < items.length; i += batchSize) {
            batches.push(items.slice(i, i + batchSize));
        }
        for (const batch of batches) {
            await this.waitForTokens('default', config);
            const batchResults = await processor(batch);
            results.push(...batchResults);
        }
        return results;
    }
    reset(key) {
        this.buckets.delete(key);
    }
    resetAll() {
        this.buckets.clear();
    }
    sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }
    getTokenCount(key) {
        const bucket = this.buckets.get(key);
        if (bucket) {
            this.refillBucket(bucket);
            return Math.floor(bucket.tokens);
        }
        return undefined;
    }
};
exports.RateLimiterService = RateLimiterService;
exports.RateLimiterService = RateLimiterService = __decorate([
    (0, common_1.Injectable)()
], RateLimiterService);
//# sourceMappingURL=rate-limiter.service.js.map