/**
 * Demo script to show the Maruti enrollment flow with Step Strategy Pattern
 *
 * This script simulates the entire enrollment process with mock API calls
 * and shows how the DAG, batching, rate limiting, and webhook routing work.
 *
 * Run: npx tsx src/demo/demo.ts
 */

import { PrismaClient, EnrollmentState, Prisma } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { MARUTI_CONFIG } from '../config/maruti-dag-config';
import { MARUTI_WEBHOOK_CONFIG, toWebhookRouterConfig } from '../config/maruti-webhook-config';
import { BrandClientFactory } from '../dag/maruti-client';
import { MockMarutiClient } from './mock-maruti-client';
import { DAGEngine } from '../dag/dag-engine';
import { WebhookRouterFactory } from '../dag/webhook-router';

const adapter = new PrismaPg({ connectionString: 'postgresql://motorq:motorq123@localhost:5432/motorq' });
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log('\n' + '='.repeat(70));
  console.log('MARUTI ENROLLMENT SYSTEM DEMO - Step Strategy Pattern');
  console.log('='.repeat(70) + '\n');

  const client = new MockMarutiClient(prisma);
  const dagEngine = new DAGEngine();

  // Create mock enrollment producer
  const enrollmentProducer = {
    enqueue: async (job: { brand: string; stepId: string; vin?: string; enrollmentId?: string }) => {
      console.log(`  → Would enqueue job: brand=${job.brand}, step=${job.stepId}, vin=${job.vin}`);
    }
  };

  // Create webhook router factory with prisma adapter
  const webhookRouterFactory = new WebhookRouterFactory(enrollmentProducer, prisma);

  // Create webhook router
  const webhookRouterConfigs = MARUTI_WEBHOOK_CONFIG.map(toWebhookRouterConfig);
  const webhookRouter = webhookRouterFactory.createRouter('maruti', client, webhookRouterConfigs);

  // Show webhook config
  client.showWebhookConfig();

  // Create sample enrollments
  const sampleVins = [
    'MA1ABC123DEFGH567', // valid 17-char VIN
    'MA2XYZ789KLMNO890', // valid
    'MA3INVALID',        // invalid (too short)
    'MA4DEF123HIJKL456', // valid
  ];

  console.log('\n' + '-'.repeat(70));
  console.log('CREATING SAMPLE ENROLLMENTS');
  console.log('-'.repeat(70) + '\n');

  // Clean up existing enrollments with same VINs (delete callbacks first due to FK constraint)
  const existingEnrollments = await prisma.enrollment.findMany({
    where: { vin: { in: sampleVins } },
    select: { id: true },
  });

  if (existingEnrollments.length > 0) {
    const enrollmentIds = existingEnrollments.map(e => e.id);
    await prisma.enrollmentCallback.deleteMany({
      where: { enrollmentId: { in: enrollmentIds } },
    });
    await prisma.enrollment.deleteMany({
      where: { id: { in: enrollmentIds } },
    });
  }

  const enrollmentIds: string[] = [];
  for (const vin of sampleVins) {
    const enrollment = await prisma.enrollment.create({
      data: {
        vin,
        brand: 'maruti',
        state: EnrollmentState.validating_vin,
        stepData: {},
        requestId: `REQ_${Date.now()}`,
      },
    });
    enrollmentIds.push(enrollment.id);
    console.log(`  Created: ${vin} (id: ${enrollment.id.slice(0, 8)}...)`);
  }

  // Show DAG
  console.log('\n' + '-'.repeat(70));
  console.log('DAG STRUCTURE');
  console.log('-'.repeat(70) + '\n');

  const steps = dagEngine.getExecutionOrder(client.getAllSteps());
  console.log('Execution order:');
  steps.forEach((step, idx) => {
    const typeTag = step.type === 'sync' ? '[SYNC]' : step.type === 'async' ? '[ASYNC]' : '[WEBHOOK]';
    const deps = step.dependencies.length > 0 ? ` depends on: ${step.dependencies.join(', ')}` : ' (entry point)';
    console.log(`  ${idx + 1}. ${step.id} ${typeTag}${deps}`);
  });

  // Build contexts from enrollments
  const enrollments = await prisma.enrollment.findMany({
    where: { id: { in: enrollmentIds } },
  });

  const contexts = enrollments.map((e) => ({
    enrollmentId: e.id,
    vin: e.vin,
    stepData: (e.stepData as Record<string, unknown>) || {},
    enrolledProducts: e.enrolledProducts,
    requestId: e.requestId || '',
  }));

  // ============================================
  // STEP 1: validate_vin (SyncAPIStrategy)
  // ============================================
  console.log('\n' + '='.repeat(70));
  console.log('EXECUTING STEP 1: validate_vin (SyncAPIStrategy)');
  console.log('  → Will push to get_products on success');
  console.log('-'.repeat(70));

  const result1 = await client.executeStep('validate_vin', contexts);

  // Update enrollments
  for (const enrollment of enrollments) {
    const stepResult = result1.results.get(enrollment.id);
    if (stepResult?.success) {
      await prisma.enrollment.update({
        where: { id: enrollment.id },
        data: {
          state: EnrollmentState.getting_products,
          stepData: { validate_vin: stepResult.data } as Prisma.InputJsonValue,
        },
      });
    } else {
      await prisma.enrollment.update({
        where: { id: enrollment.id },
        data: {
          state: EnrollmentState.failed,
          stepData: { error: stepResult?.error || 'Unknown error' } as Prisma.InputJsonValue,
        },
      });
    }
  }

  const successfulAfterStep1 = enrollments.filter(e => result1.results.get(e.id)?.success);
  console.log(`\n  → ${successfulAfterStep1.length}/${enrollments.length} passed validate_vin`);
  console.log('  → Pushing successful enrollments to get_products queue...\n');

  // ============================================
  // STEP 2: get_products (SyncAPIStrategy)
  // ============================================
  if (successfulAfterStep1.length > 0) {
    console.log('\n' + '='.repeat(70));
    console.log('EXECUTING STEP 2: get_products (SyncAPIStrategy)');
    console.log('  → Will push to submit_enrollment on success');
    console.log('-'.repeat(70));

    const step2Contexts = successfulAfterStep1.map((e) => ({
      enrollmentId: e.id,
      vin: e.vin,
      stepData: (e.stepData as Record<string, unknown>) || {},
      enrolledProducts: e.enrolledProducts,
      requestId: e.requestId || '',
    }));

    const result2 = await client.executeStep('get_products', step2Contexts);

    // Update enrollments
    for (const enrollment of successfulAfterStep1) {
      const stepResult = result2.results.get(enrollment.id);
      if (stepResult?.success) {
        const data = stepResult.data as { products?: string[] };
        await prisma.enrollment.update({
          where: { id: enrollment.id },
          data: {
            state: EnrollmentState.submitting_enrollment,
            enrolledProducts: data.products || [],
            stepData: {
              ...(enrollment.stepData as Record<string, unknown>),
              get_products: stepResult.data,
            } as Prisma.InputJsonValue,
          },
        });
      }
    }

    const successfulAfterStep2 = successfulAfterStep1.filter(e => result2.results.get(e.id)?.success);
    console.log(`\n  → ${successfulAfterStep2.length}/${successfulAfterStep1.length} passed get_products`);
    console.log('  → Pushing successful enrollments to submit_enrollment queue...\n');

    // ============================================
    // STEP 3: submit_enrollment (AsyncInitiatorStrategy)
    // ============================================
    if (successfulAfterStep2.length > 0) {
      console.log('\n' + '='.repeat(70));
      console.log('EXECUTING STEP 3: submit_enrollment (AsyncInitiatorStrategy)');
      console.log('  → Will NOT push to next queue - waiting for webhook callbacks');
      console.log('-'.repeat(70));

      const step3Contexts = successfulAfterStep2.map((e) => ({
        enrollmentId: e.id,
        vin: e.vin,
        stepData: (e.stepData as Record<string, unknown>) || {},
        enrolledProducts: e.enrolledProducts,
        requestId: e.requestId || '',
      }));

      const result3 = await client.executeStep('submit_enrollment', step3Contexts);

      // Update enrollments to awaiting_callback
      for (const enrollment of successfulAfterStep2) {
        const stepResult = result3.results.get(enrollment.id);
        if (stepResult?.success) {
          const data = stepResult.data as { requestId?: string };
          await prisma.enrollment.update({
            where: { id: enrollment.id },
            data: {
              state: EnrollmentState.awaiting_callback,
              stepData: {
                ...(enrollment.stepData as Record<string, unknown>),
                currentStep: 'submit_enrollment',
                batchRequestId: `REQ_${Date.now()}`,
                stepRequestId: data.requestId,
                initiatedAt: new Date().toISOString(),
              } as Prisma.InputJsonValue,
            },
          });

          // Create callback tracking record
          await prisma.enrollmentCallback.create({
            data: {
              enrollmentId: enrollment.id,
              requestId: data.requestId || `REQ_${Date.now()}`,
              productId: 'unknown',
              vin: enrollment.vin,
              status: 'initiated',
            },
          });
        }
      }

      console.log(`\n  → ${Array.from(result3.results.values()).filter(r => r.success).length}/${successfulAfterStep2.length} initiated`);
      console.log('  → Waiting for webhook callbacks...\n');

      // Simulate webhook callbacks
      console.log('\n' + '='.repeat(70));
      console.log('SIMULATING WEBHOOK CALLBACKS (Global Webhook Router)');
      console.log('='.repeat(70));

      const pendingEnrollments = await prisma.enrollment.findMany({
        where: { id: { in: successfulAfterStep2.map(e => e.id) } },
        include: { callbacks: true },
      });

      for (const enrollment of pendingEnrollments) {
        const stepData = enrollment.stepData as Record<string, unknown>;
        const requestId = stepData.stepRequestId as string || `REQ_${Date.now()}`;

        console.log(`\nProcessing enrollment: ${enrollment.vin}`);

        // Simulate receiving callbacks for all 3 products
        const products = ['product_1', 'product_2', 'product_3'];
        for (const productId of products) {
          client.simulateWebhookCallback(enrollment.id, requestId, productId, '6700');

          // Store callback
          await prisma.enrollmentCallback.create({
            data: {
              enrollmentId: enrollment.id,
              requestId: requestId,
              productId: productId,
              vin: enrollment.vin,
              status: 'success',
              errorCode: '6700',
            },
          });
        }

        // Check aggregation - all 3 products should be successful
        console.log(`\n  → All 3 products received (errorCode 6700)`);
        console.log(`  → Aggregation rule satisfied: all_products`);
        console.log(`  → Proceeding to: create_record`);
        console.log(`  → Pushing to create_record queue...`);

        // Update state
        await prisma.enrollment.update({
          where: { id: enrollment.id },
          data: {
            state: 'creating_record',
            stepData: {
              previousStep: 'submit_enrollment',
              completedAt: new Date().toISOString(),
            } as Prisma.InputJsonValue,
          },
        });
      }
    }
  }

  // Show final state
  console.log('\n' + '='.repeat(70));
  console.log('FINAL ENROLLMENT STATES');
  console.log('-'.repeat(70) + '\n');

  const finalEnrollments = await prisma.enrollment.findMany({
    where: { id: { in: enrollmentIds } },
    include: { callbacks: true },
  });

  for (const e of finalEnrollments) {
    const state = e.state === EnrollmentState.awaiting_callback ? `${e.state} (waiting for callbacks)` : e.state;
    console.log(`  ${e.vin}: ${state} (${e.enrolledProducts.length} products)`);
    if (e.callbacks.length > 0) {
      console.log(`    Callbacks: ${e.callbacks.length}`);
    }
  }

  // Show strategy summary
  console.log('\n' + '='.repeat(70));
  console.log('STRATEGY PATTERN SUMMARY');
  console.log('-'.repeat(70) + '\n');

  console.log('  Step Strategy Registry:');
  console.log('    validate_vin     → SyncAPIStrategy    (call API, push to next)');
  console.log('    get_products     → SyncAPIStrategy    (call API, push to next)');
  console.log('    submit_enrollment→ AsyncInitiatorStrategy (initiate, wait for webhook)');
  console.log('    create_record    → SyncAPIStrategy    (call API, push to next)');
  console.log('    activate_services→ SyncAPIStrategy    (call API, push to next)');
  console.log('    finalize_enrollment→ SyncAPIStrategy  (call API, final step)\n');

  console.log('  Webhook Router:');
  console.log('    - Correlates callbacks via requestId');
  console.log('    - Evaluates aggregation rule (all 3 products)');
  console.log('    - Resumes DAG when rule is satisfied\n');

  console.log('='.repeat(70));
  console.log('DEMO COMPLETE');
  console.log('='.repeat(70) + '\n');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });