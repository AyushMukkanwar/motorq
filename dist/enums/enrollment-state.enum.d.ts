import { EnrollmentState } from '@prisma/client';
export { EnrollmentState };
export declare const TERMINAL_STATES: (EnrollmentState | string)[];
export declare const RETRYABLE_STATES: (EnrollmentState | string)[];
export declare function isTerminalState(state: string): boolean;
export declare function isRetryableState(state: string): boolean;
