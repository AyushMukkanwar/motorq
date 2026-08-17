import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Logger,
  Headers,
  UnauthorizedException,
  Inject,
} from '@nestjs/common';
import { PrismaClient, EnrollmentState, Prisma } from '@prisma/client';
import { BrandClient } from '../types';
import { EnrollmentService } from '../services/enrollment.service';
import { EnrollmentProducer } from '../queue/enrollment.producer';

interface CallbackDto {
  requestId: string;
  productId: string;
  vin: string;
  status: string;
  errorCode?: string;
}

@Controller('webhooks')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);
  private prisma: PrismaClient;

  constructor(
    @Inject('BRAND_CLIENTS') private brandClients: Map<string, BrandClient>,
    private enrollmentService: EnrollmentService,
    private enrollmentProducer: EnrollmentProducer,
  ) {
    this.prisma = new PrismaClient();
  }

  /**
   * POST /webhooks/maruti
   * Receive enrollment callbacks from Maruti
   */
  @Post('maruti')
  @HttpCode(HttpStatus.OK)
  async handleMarutiCallback(
    @Body() payload: CallbackDto,
    @Headers('x-maruti-signature') signature: string,
  ) {
    const brandClient = this.brandClients.get('maruti');
    if (!brandClient) {
      return { success: false, error: 'Maruti client not configured' };
    }

    // Verify webhook signature
    const webhookSecret = process.env.MARUTI_WEBHOOK_SECRET;
    if (webhookSecret && signature !== webhookSecret) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    this.logger.log(
      `Received callback: requestId=${payload.requestId}, productId=${payload.productId}, vin=${payload.vin}, errorCode=${payload.errorCode}`,
    );

    // Parse callback
    const callback = brandClient.parseCallback(payload);
    if (!callback) {
      return { success: false, error: 'Invalid callback payload' };
    }

    // Find enrollment
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { requestId: callback.requestId },
      include: { callbacks: true },
    });

    if (!enrollment) {
      return { success: false, error: 'Enrollment not found' };
    }

    // Cancel callback timeout (we received the callback)
    brandClient.cancelCallbackTimeout(enrollment.id);

    // Store callback
    await this.prisma.enrollmentCallback.create({
      data: {
        enrollmentId: enrollment.id,
        requestId: callback.requestId,
        productId: callback.productId,
        vin: callback.vin,
        status: callback.status,
        errorCode: callback.errorCode,
      },
    });

    // Interpret error code
    const interpretation = brandClient.interpretCallbackError(callback.errorCode || '');
    this.logger.log(`Error code ${callback.errorCode}: ${interpretation.action} - ${interpretation.message}`);

    switch (interpretation.action) {
      case 'complete':
      case 'ignore':
        // Product enrolled - check if all products done
        await this.checkAndProceed(enrollment.id);
        break;

      case 'retry':
        // Still processing - wait for next callback
        this.logger.log(`Product ${callback.productId} still processing for ${callback.vin}`);
        break;

      case 'fail':
        // Permanent failure
        await this.prisma.enrollment.update({
          where: { id: enrollment.id },
          data: {
            state: EnrollmentState.failed,
            stepData: { error: `Callback error: ${callback.errorCode}` } as Prisma.InputJsonValue,
          },
        });
        break;
    }

    return { success: true, processed: interpretation.action };
  }

  /**
   * Check if all products are enrolled and proceed
   */
  private async checkAndProceed(enrollmentId: string): Promise<void> {
    const allEnrolled = await this.enrollmentService.checkAllProductsEnrolled(enrollmentId);

    if (!allEnrolled) {
      this.logger.log(`Not all products enrolled yet for ${enrollmentId}`);
      return;
    }

    this.logger.log(`All products enrolled for ${enrollmentId}, creating vehicle record`);

    // Update to creating_record state
    await this.prisma.enrollment.update({
      where: { id: enrollmentId },
      data: {
        state: EnrollmentState.creating_record,
      },
    });

    // Enqueue next steps - worker processes all enrollments in creating_record state
    await this.enrollmentProducer.enqueue({
      brand: 'maruti',
      stepId: 'create_record',
    });
  }
}