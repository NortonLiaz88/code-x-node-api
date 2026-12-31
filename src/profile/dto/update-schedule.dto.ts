import { ApiProperty } from '@nestjs/swagger';
import { DayOfWeek, TimeSlot } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class UpdateScheduleFormDTO {
  @ApiProperty()
  @IsString()
  name: string;

  @ApiProperty()
  @IsOptional()
  @IsString()
  icon: string;

  @ApiProperty()
  @IsString()
  color: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  goalCount: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  goalFrequency: number;

  @ApiProperty({ enum: DayOfWeek, isArray: true })
  @IsArray()
  @IsEnum(DayOfWeek, { each: true })
  days: DayOfWeek[];

  @ApiProperty({ enum: TimeSlot })
  @IsEnum(TimeSlot)
  timeSlot: TimeSlot;

  @ApiProperty()
  @IsBoolean()
  remind: boolean;
}
