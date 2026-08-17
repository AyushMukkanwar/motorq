export declare const DEFAULT_CONFIG: {
    timeout: {
        sync: string;
        async: string;
    };
    rateLimit: {
        requestsPerSecond: number;
        batchSize: number;
    };
    retry: {
        maxAttempts: number;
        initialDelay: string;
        maxDelay: string;
        multiplier: number;
    };
};
