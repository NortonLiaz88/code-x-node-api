import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { Language, CourseLevel, ActivityType } from '@prisma/client';
import { findCourse } from 'src/courses/course-for';
import {
  LessonDocument,
  isPublished,
  positionOf,
  questionOf,
  statusOf,
  topicOf,
} from './lesson-document';

const LESSON_TYPES: ActivityType[] = [
  ActivityType.code_organization,
  ActivityType.multiple_choice,
  ActivityType.code_completion_exercise,
  ActivityType.explanation,
];

@Injectable()
export class CronActivityService implements OnModuleInit {
  private readonly logger = new Logger(CronActivityService.name);

  private readonly languages: Language[] = [
    Language.Python,
    Language.Java,
    Language.CPlusPlus,
    Language.JavaScript,
    Language.Ruby,
    Language.R,
    Language.CSharp,
    Language.Kotlin,
    Language.PHP,
    Language.TypeScript,
    Language.Rust,
    Language.Perl,
  ];

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly prisma: PrismaClientService,
  ) {}

  async onModuleInit() {
    await this.syncActivitiesWithMongo();
  }

  @Cron(CronExpression.EVERY_12_HOURS, { disabled: false })
  async syncActivitiesWithMongo() {
    for (const language of this.languages) {
      for (const type of LESSON_TYPES) {
        // A collection that can't be read must not keep the others, or the
        // API itself, from starting.
        try {
          const lessons = await this.getActivitiesFromCollection(
            language.toLowerCase(),
            type,
          );
          this.logger.log(
            `Atividades encontradas para ${language}: ${lessons.length} ${type}`,
          );
          await this.processActivities(lessons, language, type);
        } catch (error) {
          this.logger.error(
            `Não foi possível sincronizar ${type} de ${language}: ${error}`,
          );
        }
      }
    }
  }

  // Função para buscar documentos de um tipo específico em uma coleção de linguagem
  private async getActivitiesFromCollection(
    collectionName: string,
    documentType: string,
  ): Promise<LessonDocument[]> {
    const model = this.connection.collection(collectionName);
    return await model.find({ template_name: documentType }).toArray();
  }

  // Processa e sincroniza atividades com o banco de dados Prisma
  private async processActivities(
    activities: LessonDocument[],
    language: Language,
    activityType: ActivityType,
  ) {
    for (const activity of activities) {
      // One document that can't be saved must not stop the ones after it.
      try {
        await this.syncActivity(activity, language, activityType);
      } catch (error) {
        this.logger.error(
          `Atividade ${activity?._id} de ${language} não sincronizada: ${error}`,
        );
      }
    }
  }

  private async syncActivity(
    activity: LessonDocument,
    language: Language,
    activityType: ActivityType,
  ) {
    const referenceId = activity._id.toString();
    const name = questionOf(activity);
    if (!name) {
      this.logger.warn(`Atividade ${referenceId} sem pergunta: ignorada`);
      return;
    }
    const level = this.getCourseLevel(activity.level); // Mapeia o nível para o enum CourseLevel
    const place = {
      position: positionOf(activity),
      topic: topicOf(activity),
      published: isPublished(activity),
      status: statusOf(activity),
    };

    const existingActivity = await this.prisma.activity.findUnique({
      where: { referenceId },
    });
    if (existingActivity) {
      // The document says where the lesson comes, what it is about and
      // whether students get it; the row follows it.
      if (
        Object.keys(place).some((key) => existingActivity[key] !== place[key])
      ) {
        await this.prisma.activity.update({
          where: { referenceId },
          data: place,
        });
        this.logger.log(
          `Lugar na trilha atualizado (${place.position}, ${place.topic}): ${name}`,
        );
      }
      return;
    }

    const course = await findCourse(this.prisma, language, level);
    if (!course) {
      this.logger.warn(
        `Curso não encontrado para ${language} e nível ${level}`,
      );
      return;
    }
    await this.prisma.activity.create({
      data: {
        name,
        description: `${activityType} - ${language}`,
        referenceId,
        level: level,
        ...place,
        course: { connect: { id: course.id } },
        type: activityType,
      },
    });
    this.logger.log(`Atividade sincronizada para ${course.name}: ${name}`);
  }

  // Mapeia o nível de dificuldade para o enum CourseLevel do Prisma
  private getCourseLevel(level: unknown): CourseLevel {
    switch (typeof level === 'string' ? level.toLowerCase() : undefined) {
      case 'beginner':
        return CourseLevel.beginner;
      case 'intermediate':
        return CourseLevel.intermediate;
      case 'advanced':
        return CourseLevel.advanced;
      default:
        return CourseLevel.beginner;
    }
  }
}
