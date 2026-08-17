import { IsString, IsArray, IsOptional, ArrayMinSize } from 'class-validator';

export class EnrollVehicleDto {
  @IsString()
  vin: string;

  @IsOptional()
  @IsString()
  brand?: string;

  @IsOptional()
  @IsString()
  userId?: string;
}

export class EnrollVehiclesRequestDto {
  @IsArray()
  @ArrayMinSize(1)
  vehicles: EnrollVehicleDto[];
}