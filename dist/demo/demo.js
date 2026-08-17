"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const mock_maruti_client_1 = require("../maruti/mock-maruti-client");
const dag_engine_1 = require("../dag/dag-engine");
const prisma = new client_1.PrismaClient();
async function main() {
    console.log('\n' + '='.repeat(70));
    console.log('MARUTI ENROLLMENT SYSTEM DEMO');
    console.log('='.repeat(70) + '\n');
    const client = new mock_maruti_client_1.MockMarutiClient();
    const dagEngine = new dag_engine_1.DAGEngine();
    const sampleVins = [
        'MA1ABC123DEFGH567',
        'MA2XYZ789KLMNO890',
        'MA3INVALID',
        'MA4DEF123HIJKL456',
    ];
    console.log('Creating sample enrollments...\n');
    const enrollmentIds = [];
    for (const vin of sampleVins) {
        const enrollment = await prisma.enrollment.create({
            data: {
                vin,
                brand: 'maruti',
                state: client_1.EnrollmentState.validating_vin,
                stepData: {},
            },
        });
        enrollmentIds.push(enrollment.id);
        console.log(`  Created: ${vin} (id: ${enrollment.id.slice(0, 8)}...)`);
    }
    console.log('\n' + '-'.repeat(70));
    console.log('DAG STRUCTURE');
    console.log('-'.repeat(70));
    const steps = dagEngine.topologicalSort(client.getConfig().steps);
    steps.forEach((step, idx) => {
        const deps = step.dependencies.length > 0 ? ` (depends on: ${step.dependencies.join(', ')})` : ' (entry point)';
        console.log(`  ${idx + 1}. ${step.id}${deps}`);
    });
    console.log('\n' + '-'.repeat(70));
    console.log('EXECUTING STEP 1: validate_vin');
    console.log('-'.repeat(70));
    const enrollments = await prisma.enrollment.findMany({
        where: { id: { in: enrollmentIds } },
    });
    const contexts = enrollments.map((e) => ({
        enrollmentId: e.id,
        vin: e.vin,
        stepData: e.stepData,
        enrolledProducts: e.enrolledProducts,
        requestId: e.requestId || '',
    }));
    const result = await client.executeStep('validate_vin', contexts);
    for (const enrollment of enrollments) {
        const stepResult = result.results.get(enrollment.id);
        if (stepResult?.success) {
            await prisma.enrollment.update({
                where: { id: enrollment.id },
                data: {
                    state: client_1.EnrollmentState.getting_products,
                    stepData: { validate_vin: stepResult.data },
                },
            });
        }
        else {
            await prisma.enrollment.update({
                where: { id: enrollment.id },
                data: {
                    state: client_1.EnrollmentState.failed,
                    stepData: { error: stepResult?.error || 'Unknown error' },
                },
            });
        }
    }
    const successfulEnrollments = enrollments.filter((e) => result.results.get(e.id)?.success);
    if (successfulEnrollments.length > 0) {
        console.log('\n' + '-'.repeat(70));
        console.log(`EXECUTING STEP 2: get_products (${successfulEnrollments.length} enrollments)`);
        console.log('-'.repeat(70));
        const step2Contexts = successfulEnrollments.map((e) => ({
            enrollmentId: e.id,
            vin: e.vin,
            stepData: e.stepData,
            enrolledProducts: e.enrolledProducts,
            requestId: e.requestId || '',
        }));
        const result2 = await client.executeStep('get_products', step2Contexts);
        for (const enrollment of successfulEnrollments) {
            const stepResult = result2.results.get(enrollment.id);
            if (stepResult?.success) {
                const data = stepResult.data;
                await prisma.enrollment.update({
                    where: { id: enrollment.id },
                    data: {
                        state: client_1.EnrollmentState.submitting_enrollment,
                        enrolledProducts: data.products || [],
                        stepData: { ...enrollment.stepData, get_products: stepResult.data },
                    },
                });
            }
        }
    }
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
//# sourceMappingURL=demo.js.map