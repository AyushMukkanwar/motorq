import { BrandConfig } from '../types';
import { MARUTI_WEBHOOK_CONFIG } from './maruti-webhook-config';

/**
 * Maruti Brand DAG Configuration (JSON-driven)
 *
 * This configuration drives the entire enrollment workflow for Maruti.
 * It defines:
 * - The API connection details
 * - The DAG of steps with their dependencies
 * - The step types (sync, async, webhook)
 * - Rate limiting per step
 * - Callback handling configuration
 */
export const MARUTI_CONFIG: BrandConfig = {
  brand: 'maruti',
  api: {
    baseUrl: process.env.MARUTI_API_URL || 'https://api.maruti-suzuki.com',
    auth: {
      type: 'api_key',
      header: 'X-Maruti-API-Key',
      key: process.env.MARUTI_API_KEY || '',
    },
    timeout: '30s',
  },

  steps: [
    // ============================================
    // Step 1: Validate VIN (Sync)
    // ============================================
    {
      id: 'validate_vin',
      name: 'Validate Vehicle Identification Number',
      type: 'sync',
      dependencies: [],
      rateLimit: { requestsPerSecond: 5, batchSize: 50 },
      endpoint: '/api/v1/vehicles/validate',
      method: 'POST',
      retryable: true,
    },

    // ============================================
    // Step 2: Get Products (Sync)
    // ============================================
    {
      id: 'get_products',
      name: 'Get Available Products for Vehicle',
      type: 'sync',
      dependencies: ['validate_vin'],
      rateLimit: { requestsPerSecond: 10, batchSize: 1 },
      endpoint: '/api/v1/vehicles/{vin}/products',
      method: 'GET',
      retryable: true,
    },

    // ============================================
    // Step 3: Submit Enrollment (Async - initiates process)
    // ============================================
    {
      id: 'submit_enrollment',
      name: 'Submit Enrollment Request',
      type: 'async',
      dependencies: ['get_products'],
      rateLimit: { requestsPerSecond: 10, batchSize: 1 },
      endpoint: '/api/v1/enrollments/submit',
      method: 'POST',
      retryable: true,
      // The webhook router uses MARUTI_WEBHOOK_CONFIG to handle callbacks
    },

    // ============================================
    // Step 4: Create Record (Sync - called after async completes)
    // ============================================
    {
      id: 'create_record',
      name: 'Create Vehicle Record in System',
      type: 'sync',
      dependencies: ['submit_enrollment'], // Satisfied when webhook router pushes to queue
      rateLimit: { requestsPerSecond: 10, batchSize: 10 },
      endpoint: '/api/v1/vehicles/{vin}/record',
      method: 'POST',
      retryable: true,
    },

    // ============================================
    // Step 5: Activate Services (Sync)
    // ============================================
    {
      id: 'activate_services',
      name: 'Activate Fleet Services',
      type: 'sync',
      dependencies: ['create_record'],
      rateLimit: { requestsPerSecond: 20, batchSize: 20 },
      endpoint: '/api/v1/vehicles/{vin}/services',
      method: 'POST',
      retryable: true,
    },

    // ============================================
    // Step 6: Finalize Enrollment (Sync)
    // ============================================
    {
      id: 'finalize_enrollment',
      name: 'Finalize Enrollment',
      type: 'sync',
      dependencies: ['activate_services'],
      rateLimit: { requestsPerSecond: 20, batchSize: 50 },
      endpoint: '/api/v1/enrollments/{vin}/finalize',
      method: 'PUT',
      retryable: false, // Final step, don't retry
    },
  ],

  callback: {
    timeout: '24h',
    maxRetries: 3,
  },
};

/**
 * Maruti DAG Visualization (for documentation)
 *
 *   validate_vin ──→ get_products ──→ submit_enrollment (async)
 *                                             │
 *                                             │ (webhook router waits for 3 product callbacks)
 *                                             ↓ (all products enrolled)
 *                                        create_record ──→ activate_services ──→ finalize_enrollment
 *                                             ↑                                          │
 *                                             └───────────── (retry on failure) ──────────┘
 */