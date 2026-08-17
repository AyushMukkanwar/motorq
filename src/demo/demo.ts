/**
 * Demo script to show the Maruti enrollment flow
 *
 * This script simulates the entire enrollment process with mock API calls
 * and shows how the DAG, batching, and rate limiting work.
 *
 * Run: npx tsx src/demo/demo.ts
 */

import { PrismaClient, EnrollmentState, Prisma } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { MARUTI_CONFIG } from '../dag/maruti.config';
import { BrandClientFactory } from '../dag/maruti-client';
import { MockMarutiClient } from './mock-maruti-client';
import { DAGEngine } from '../dag/dag-engine';

const adapter = new PrismaPg({ connectionString: 'postgresql://motorq:motorq123@localhost:5432/motorq' });
const prisma = new PrismaClient({ adapter });

// Factory creates brand client from config (use MockMarutiClient for demo)
const factory = new BrandClientFactory();
const client = new MockMarutiClient(); // In production: factory.create(MARUTI_CONFIG)

async function main() {
  console.log('\n' + '='.repeat(70));
  console.log('MARUTI ENROLLMENT SYSTEM DEMO');
  console.log('='.repeat(70) + '\n');

  const client = new MockMarutiClient();
  const dagEngine = new DAGEngine();

  // Create sample enrollments
  const sampleVins = [
    'MA1ABC123DEFGH567', // valid 17-char VIN
    'MA2XYZ789KLMNO890', // valid
    'MA3INVALID',        // invalid (too short)
    'MA4DEF123HIJKL456', // valid
  ];

  console.log('Creating sample enrollments...\n');

  // Clean up existing enrollments with same VINs
  await prisma.enrollment.deleteMany({
    where: { vin: { in: sampleVins } },
  });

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
  console.log('-'.repeat(70));
  const steps = dagEngine.getExecutionOrder(client.getAllSteps());
  steps.forEach((step, idx) => {
    const deps = step.dependencies.length > 0 ? ` (depends on: ${step.dependencies.join(', ')})` : ' (entry point)';
    console.log(`  ${idx + 1}. ${step.id}${deps}`);
  });

  // Show first step - validate_vin
  console.log('\n' + '-'.repeat(70));
  console.log('EXECUTING STEP 1: validate_vin');
  console.log('-'.repeat(70));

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

  // Execute step
  const result = await client.executeStep('validate_vin', contexts);

  // Update enrollments
  for (const enrollment of enrollments) {
    const stepResult = result.results.get(enrollment.id);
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

  // Get successful enrollments for next step
  const successfulEnrollments = enrollments.filter(
    (e) => result.results.get(e.id)?.success,
  );

  if (successfulEnrollments.length > 0) {
    console.log('\n' + '-'.repeat(70));
    console.log(`EXECUTING STEP 2: get_products (${successfulEnrollments.length} enrollments)`);
    console.log('-'.repeat(70));

    const step2Contexts = successfulEnrollments.map((e) => ({
      enrollmentId: e.id,
      vin: e.vin,
      stepData: (e.stepData as Record<string, unknown>) || {},
      enrolledProducts: e.enrolledProducts,
      requestId: e.requestId || '',
    }));

    const result2 = await client.executeStep('get_products', step2Contexts);

    // Update enrollments
    for (const enrollment of successfulEnrollments) {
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
  }

  // Show final state
  console.log('\n' + '-'.repeat(70));
  console.log('FINAL ENROLLMENT STATES');
  console.log('-'.repeat(70));

  const finalEnrollments = await prisma.enrollment.findMany({
    where: { id: { in: enrollmentIds } },
  });

  for (const e of finalEnrollments) {
    console.log(`  ${e.vin}: ${e.state} (${e.enrolledProducts.length} products)`);
  }

  console.log('\n' + '='.repeat(70));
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