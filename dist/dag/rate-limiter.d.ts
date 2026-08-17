import { RateLimitConfig } from '../types';
export declare class RateLimiter {
    private buckets;
    acquire(key: string, config: RateLimitConfig): Promise<void>;
    reset(key: string): void;
    resetAll(): void;
    private getBucket;
    private refill;
    private sleep;
}
