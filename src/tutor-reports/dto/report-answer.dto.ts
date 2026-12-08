import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const REPORT_REASONS = ['offensive', 'wrong', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export class ReportAnswerDto {
  @ApiProperty({
    enum: REPORT_REASONS,
    description:
      'offensive: offensive or inappropriate; wrong: wrong or misleading',
  })
  @IsIn(REPORT_REASONS, { message: 'Escolha um motivo.' })
  reason: ReportReason;

  @ApiProperty({ description: "The tutor's answer, as the chat showed it" })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  answer: string;

  @ApiPropertyOptional({
    description: "The student's question just before the answer",
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  question?: string;
}
