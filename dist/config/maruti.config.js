"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_CONFIG = void 0;
exports.DEFAULT_CONFIG = {
    timeout: {
        sync: '30s',
        async: '24h',
    },
    rateLimit: {
        requestsPerSecond: 5,
        batchSize: 10,
    },
    retry: {
        maxAttempts: 3,
        initialDelay: '1s',
        maxDelay: '60s',
        multiplier: 2,
    },
};
//# sourceMappingURL=maruti.config.js.map