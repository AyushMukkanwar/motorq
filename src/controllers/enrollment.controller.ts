import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { EnrollmentService } from '../services/enrollment.service';
import { EnrollmentProducer } from '../queue/enrollment.producer';
import { EnrollVehiclesRequestDto, EnrollVehicleDto } from '../dto/enroll.dto';
import { EnrollmentState } from '../enums/enrollment-state.enum';

@Controller('enrollments')
export class EnrollmentController {
  private readonly logger = new Logger(EnrollmentController.name);

  constructor(
    private enrollmentService: EnrollmentService,
    private enrollmentProducer: EnrollmentProducer,
  ) {}

  /**
   * POST /enrollments
   * Enroll a list of vehicles
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async enrollVehicles(@Body() dto: EnrollVehiclesRequestDto) {
    this.logger.log(`Received enrollment request for ${dto.vehicles.length} vehicles`);

    // Process each vehicle
    const results = await this.enrollmentService.enrollVehicles(dto.vehicles);

    // Worker processes ALL enrollments in validating_vin state
    // Just need to enqueue once - worker will query all enrollments in that state
    const hasSuccessful = results.some((r) => r.success && r.enrollmentId);
    if (hasSuccessful) {
      await this.enrollmentProducer.enqueue({
        brand: 'maruti',
        stepId: 'validate_vin',
      });
    }

    return {
      success: true,
      results: results.map((r, i) => ({
        vin: dto.vehicles[i].vin,
        enrollmentId: r.enrollmentId,
        success: r.success,
        error: r.error,
      })),
    };
  }

  /**
   * GET /enrollments/:vin
   * Get enrollment status by VIN
   */
  @Get(':vin')
  async getEnrollment(@Param('vin') vin: string) {
    const enrollment = await this.enrollmentService.getEnrollmentByVin(vin);

    if (!enrollment) {
      return {
        success: false,
        error: 'Enrollment not found',
      };
    }

    const callbacks = await this.enrollmentService.getCallbacks(enrollment.id);

    return {
      success: true,
      enrollment: {
        id: enrollment.id,
        vin: enrollment.vin,
        brand: enrollment.brand,
        state: enrollment.state,
        enrolledProducts: enrollment.enrolledProducts,
        requestId: enrollment.requestId,
        createdAt: enrollment.createdAt,
        updatedAt: enrollment.updatedAt,
        callbacks: callbacks.map((c) => ({
          productId: c.productId,
          status: c.status,
          errorCode: c.errorCode,
          receivedAt: c.receivedAt,
        })),
      },
    };
  }

  /**
   * GET /enrollments
   * List all enrollments (with optional filters)
   */
  @Get()
  async listEnrollments() {
    const enrollments = await this.enrollmentService.getIncompleteEnrollments();

    return {
      success: true,
      count: enrollments.length,
      enrollments: enrollments.map((e) => ({
        id: e.id,
        vin: e.vin,
        brand: e.brand,
        state: e.state,
        retryCount: e.retryCount,
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
      })),
    };
  }
}