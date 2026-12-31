import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { NewProgress } from 'src/progress/dto/progress.dto';

export class RevealAnswerDto {
  @ApiProperty()
  @IsString()
  courseName: string;

  @ApiProperty({ description: "The lesson's reference id" })
  @IsString()
  activityId: string;
}

export class RegistertUserActivityDto extends RevealAnswerDto {
  @ApiProperty()
  @IsString()
  response: string;
}

export class AnswerProgressDto implements NewProgress {
  @ApiProperty({ description: 'Diamonds this answer earned' })
  accumulatedDiamonds: number;

  @ApiProperty({ description: 'XP this answer earned' })
  accumulatedExpirience: number;

  @ApiProperty({ nullable: true, type: Number, description: 'Always null' })
  accumulatedTime: null;

  @ApiProperty()
  studyDaysThisMonth: number;

  @ApiProperty()
  studyDaysTotal: number;

  @ApiProperty()
  consecutiveDays: number;
}

export class UserActivityResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  userCourseId: number;

  @ApiProperty({ description: "The lesson's numeric id" })
  activityId: number;

  @ApiProperty()
  correct: boolean;

  @ApiProperty()
  finished: boolean;

  @ApiProperty({ description: 'Always false: this row is an answer' })
  revealed: boolean;

  @ApiProperty({ nullable: true, type: Date })
  completionDate: Date | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiProperty({
    description:
      'Wrong answers to this lesson since the student last got it right or saw the answer',
  })
  wrongAnswers: number;

  @ApiProperty({ description: 'Whether POST /user-activities/answer is open' })
  canSeeAnswer: boolean;

  @ApiPropertyOptional({
    description:
      'Why the chosen option is wrong. Only after a wrong answer, when the lesson has one for that option',
  })
  explanation?: string;

  @ApiProperty({ type: AnswerProgressDto })
  progress: AnswerProgressDto;
}

export class ReadExplanationDto extends RevealAnswerDto {}

export class ExplanationReadDto {
  @ApiProperty({ description: "The lesson's reference id, as sent" })
  activityId: string;

  @ApiProperty({ enum: [true] })
  finished: true;

  @ApiProperty({
    type: AnswerProgressDto,
    description: 'Reading earns no diamonds or XP: both are 0',
  })
  progress: AnswerProgressDto;
}

export class RevealedAnswerDto {
  @ApiProperty({ description: "The lesson's reference id, as sent" })
  activityId: string;

  @ApiProperty()
  correctAnswer: string;

  @ApiProperty({ enum: [true] })
  revealed: true;
}
