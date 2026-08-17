"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GenericBrandClient = void 0;
const axios_1 = __importDefault(require("axios"));
const dag_engine_1 = require("./dag-engine");
const rate_limiter_1 = require("./rate-limiter");
class GenericBrandClient {
    constructor(config) {
        this.callbackTimers = new Map();
        this.brand = config.brand;
        this.config = config;
        this.client = axios_1.default.create({
            baseURL: config.api.baseUrl,
            timeout: this.parseTimeout(config.api.timeout),
            headers: {
                [config.api.auth.header]: config.api.auth.key,
                'Content-Type': 'application/json',
            },
        });
        this.dagEngine = new dag_engine_1.DAGEngine();
        this.rateLimiter = new rate_limiter_1.RateLimiter();
        const validation = this.dagEngine.validateDAG(config.steps);
        if (!validation.valid) {
            throw new Error(`Invalid DAG for ${config.brand}: ${validation.errors.join(', ')}`);
        }
    }
    getAllSteps() {
        return this.config.steps;
    }
    getEntrySteps() {
        return this.dagEngine.getEntrySteps(this.config.steps);
    }
    getNextSteps(completedSteps) {
        return this.dagEngine.getReadySteps(this.config.steps, completedSteps);
    }
    getStepConfig(stepId) {
        return this.config.steps.find((s) => s.id === stepId);
    }
    stepToState(stepId) {
        return stepId;
    }
    getExecutionOrder() {
        return this.dagEngine.getExecutionOrder(this.config.steps);
    }
    async executeStep(stepId, enrollments) {
        const stepConfig = this.getStepConfig(stepId);
        if (!stepConfig) {
            return {
                success: false,
                results: new Map(),
                failedCount: enrollments.length,
                successCount: 0,
            };
        }
        const { requestsPerSecond, batchSize = 1 } = stepConfig.rateLimit;
        const results = new Map();
        let successCount = 0;
        let failedCount = 0;
        for (let i = 0; i < enrollments.length; i += batchSize) {
            const batch = enrollments.slice(i, i + batchSize);
            await this.rateLimiter.acquire(`${this.brand}:${stepId}`, stepConfig.rateLimit);
            const batchResult = await this.executeBatch(stepId, batch, stepConfig);
            for (const [id, result] of batchResult) {
                results.set(id, result);
                if (result.success) {
                    successCount++;
                }
                else {
                    failedCount++;
                }
            }
        }
        return {
            success: failedCount === 0,
            results,
            failedCount,
            successCount,
        };
    }
    async executeBatch(stepId, enrollments, stepConfig) {
        const results = new Map();
        switch (stepConfig.method) {
            case 'POST':
                for (const enrollment of enrollments) {
                    try {
                        const response = await this.client.post(stepConfig.endpoint, {
                            ...this.buildRequestBody(stepId, enrollment),
                        });
                        results.set(enrollment.enrollmentId, { success: true, data: response.data });
                    }
                    catch (error) {
                        results.set(enrollment.enrollmentId, {
                            success: false,
                            error: this.getErrorMessage(error),
                            errorCode: this.getErrorCode(error),
                        });
                    }
                }
                break;
            case 'GET':
                for (const enrollment of enrollments) {
                    try {
                        const response = await this.client.get(stepConfig.endpoint, {
                            params: this.buildQueryParams(stepId, enrollment),
                        });
                        results.set(enrollment.enrollmentId, { success: true, data: response.data });
                    }
                    catch (error) {
                        results.set(enrollment.enrollmentId, {
                            success: false,
                            error: this.getErrorMessage(error),
                            errorCode: this.getErrorCode(error),
                        });
                    }
                }
                break;
            default:
                for (const enrollment of enrollments) {
                    results.set(enrollment.enrollmentId, {
                        success: false,
                        error: `Unsupported method: ${stepConfig.method}`,
                    });
                }
        }
        return results;
    }
    buildRequestBody(stepId, enrollment) {
        return {
            vims: [enrollment.vin],
        };
    }
    buildQueryParams(stepId, enrollment) {
        return {
            vin: enrollment.vin,
        };
    }
    parseCallback(payload) {
        const data = payload;
        if (!data.requestId || !data.productId || !data.vin) {
            return null;
        }
        return {
            requestId: String(data.requestId),
            productId: String(data.productId),
            vin: String(data.vin),
            status: String(data.status || 'unknown'),
            errorCode: data.errorCode ? String(data.errorCode) : undefined,
        };
    }
    interpretCallbackError(errorCode) {
        switch (errorCode) {
            case '6100':
                return { action: 'retry', message: 'Still processing' };
            case '6700':
                return { action: 'complete', message: 'Successfully enrolled' };
            case '6800':
                return { action: 'ignore', message: 'Duplicate request' };
            default:
                return { action: 'fail', message: `Unknown error: ${errorCode}` };
        }
    }
    getCallbackTimeout() {
        const timeout = this.config.callback?.timeout || '24h';
        return this.parseTimeout(timeout);
    }
    startCallbackTimeout(enrollmentId, callback) {
        const timeoutMs = this.getCallbackTimeout();
        const timer = setTimeout(() => {
            this.callbackTimers.delete(enrollmentId);
            callback();
        }, timeoutMs);
        this.callbackTimers.set(enrollmentId, timer);
    }
    cancelCallbackTimeout(enrollmentId) {
        const timer = this.callbackTimers.get(enrollmentId);
        if (timer) {
            clearTimeout(timer);
            this.callbackTimers.delete(enrollmentId);
        }
    }
    parseTimeout(timeout) {
        const match = timeout.match(/^(\d+)(ms|s|m|h)$/);
        if (!match)
            return 30000;
        const value = parseInt(match[1]);
        const unit = match[2];
        switch (unit) {
            case 'ms': return value;
            case 's': return value * 1000;
            case 'm': return value * 60 * 1000;
            case 'h': return value * 60 * 60 * 1000;
            default: return 30000;
        }
    }
    getErrorMessage(error) {
        return error?.message || 'Unknown error';
    }
    getErrorCode(error) {
        return error?.response?.status?.toString();
    }
}
exports.GenericBrandClient = GenericBrandClient;
//# sourceMappingURL=brand-client.js.map