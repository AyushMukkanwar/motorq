import { EnrollmentState } from '@prisma/client';

// Re-export for convenience
export { EnrollmentState };

// Terminal states - no further processing
export const TERMINAL_STATES: (EnrollmentState | string)[] = [
  'completed',
  'failed_permanent',
];

// States that need retry
export const RETRYABLE_STATES: (EnrollmentState | string)[] = [
  'failed',
  'validating_vin',
  'getting_products',
  'submitting_enrollment',
];

export function isTerminalState(state: string): boolean {
  return TERMINAL_STATES.includes(state);
}

export function isRetryableState(state: string): boolean {
  return RETRYABLE_STATES.includes(state);
}