import { RateLimitConfig } from '../types';
export declare class RateLimiterService {
    private buckets;
    private getBucket;
    private refillBucket;
    acquire(key: string, config: RateLimitConfig): Promise<boolean>;
    waitForTokens(key: string, config: RateLimitConfig): Promise<number>;
    processWithRateLimit<T, R>(items: T[], batchSize: number, config: RateLimitConfig, processor: (batch: T[]) => Promise<R[]>): Promise<R[]>;
    reset(key: string): void;
    resetAll(): void;
    private sleep;
    getTokenCount(key: string): number | undefined;
}
