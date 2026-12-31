import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

/** What happened, as the student chose it from the app's list. */
export const PROBLEM_KINDS = [
  'app_broken',
  'lesson_error',
  'unclear',
  'other',
] as const;
export type ProblemKind = (typeof PROBLEM_KINDS)[number];

/** The screen the student came from. */
export const PROBLEM_SCREENS = [
  'account',
  'lesson',
  'lesson_not_loaded',
  'path_not_loaded',
  'courses_not_loaded',
] as const;
export type ProblemScreen = (typeof PROBLEM_SCREENS)[number];

export const MAX_PROBLEM_TEXT = 1000;
export const TEXT_REQUIRED = 'Escreva o que aconteceu.';
export const TEXT_TOO_LONG = `Use até ${MAX_PROBLEM_TEXT} caracteres.`;

// Versions and models as phones write them: "1.0-beta", "14", "SM-A155M".
// One line, no control characters: they are copied into an email.
const DEVICE_WORDS = /^[\p{L}\p{N} ._()+\/-]+$/u;

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
// An empty text is no text.
const trimmedOrNone = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

export class ProblemReportDto {
  @ApiProperty({
    enum: PROBLEM_KINDS,
    description:
      'app_broken: the app stopped or does not work; lesson_error: a lesson has a mistake; unclear: the student did not understand what to do',
  })
  @IsIn(PROBLEM_KINDS, { message: 'Escolha o que aconteceu.' })
  kind: ProblemKind;

  @ApiPropertyOptional({
    maxLength: MAX_PROBLEM_TEXT,
    description: "The student's own words. Required when `kind` is `other`.",
  })
  @Transform(trimmedOrNone)
  @ValidateIf((report) => report.kind === 'other' || report.text !== undefined)
  @IsString({ message: TEXT_REQUIRED })
  @IsNotEmpty({ message: TEXT_REQUIRED })
  @MaxLength(MAX_PROBLEM_TEXT, { message: TEXT_TOO_LONG })
  text?: string;

  @ApiProperty({ enum: PROBLEM_SCREENS })
  @IsIn(PROBLEM_SCREENS)
  screen: ProblemScreen;

  @ApiPropertyOptional({
    description:
      "The lesson the student was in: its id in the lesson store (the path's `referenceId`). One that is not a lesson is ignored.",
  })
  @IsOptional()
  @IsMongoId()
  lessonId?: string;

  @ApiPropertyOptional({
    description:
      'The version of the lesson the student saw (`recordVersion` of the lesson). Without it, the version the lesson has now is kept.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  lessonVersion?: number;

  @ApiPropertyOptional({ example: '1.0-beta', maxLength: 32 })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(32)
  @Matches(DEVICE_WORDS)
  appVersion?: string;

  @ApiPropertyOptional({ example: '14', maxLength: 32 })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(32)
  @Matches(DEVICE_WORDS)
  androidVersion?: string;

  @ApiPropertyOptional({ example: 'samsung SM-A155M', maxLength: 64 })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(64)
  @Matches(DEVICE_WORDS)
  deviceModel?: string;
}

export class ResolveProblemReportDto {
  @ApiProperty({ description: 'true: done; false: open again' })
  @IsBoolean()
  resolved: boolean;
}
