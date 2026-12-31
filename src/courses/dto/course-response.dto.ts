import { ApiProperty } from '@nestjs/swagger';
import { Activity, CourseLevel, Language, UserCourse } from '@prisma/client';
import { IsEnum } from 'class-validator';

export interface ActivityResponse extends Omit<Activity, 'published'> {
  enabled: boolean;
  finished: boolean;
  revealed: boolean;
}

export type CourseEntity = {
  id: number;
  name: string;
  language: Language;
  level: CourseLevel;
  userCourse?: UserCourse[];
  activties?: Activity[];
};

/** The course to use, named as GET /courses names it. */
export class ChooseCourseDto {
  @ApiProperty({ enum: Language })
  @IsEnum(Language)
  language: Language;

  @ApiProperty({ enum: CourseLevel })
  @IsEnum(CourseLevel)
  level: CourseLevel;
}

export class CourseSummaryDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: Language })
  language: Language;

  @ApiProperty({ enum: CourseLevel })
  level: CourseLevel;

  @ApiProperty({ description: 'How many lessons the course has' })
  lessons: number;

  @ApiProperty({
    description:
      'How many of them the student finished (right, shown, or read)',
  })
  finished: number;

  @ApiProperty({ description: "Whether it is the student's active course" })
  active: boolean;
}
