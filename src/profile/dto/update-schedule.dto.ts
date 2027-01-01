import { ApiProperty } from '@nestjs/swagger';
import { DayOfWeek, TimeSlot } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  DAYS_IN_A_WEEK,
  SCHEDULE_GOAL_MAX,
  SCHEDULE_NAME_MAX,
  SCHEDULE_STYLE_MAX,
} from 'src/main/dto/schedule/schedule-rules';

export class UpdateScheduleFormDTO {
  @ApiProperty()
  @IsString()
  @MaxLength(SCHEDULE_NAME_MAX)
  name: string;

  @ApiProperty()
  @IsOptional()
  @IsString()
  @MaxLength(SCHEDULE_STYLE_MAX)
  icon: string;

  @ApiProperty()
  @IsString()
  @MaxLength(SCHEDULE_STYLE_MAX)
  color: string;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(SCHEDULE_GOAL_MAX)
  goalCount: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(SCHEDULE_GOAL_MAX)
  goalFrequency: number;

  @ApiProperty({ enum: DayOfWeek, isArray: true })
  @IsArray()
  @ArrayMaxSize(DAYS_IN_A_WEEK)
  @IsEnum(DayOfWeek, { each: true })
  days: DayOfWeek[];

  @ApiProperty({ enum: TimeSlot })
  @IsEnum(TimeSlot)
  timeSlot: TimeSlot;

  @ApiProperty()
  @IsBoolean()
  remind: boolean;
}
