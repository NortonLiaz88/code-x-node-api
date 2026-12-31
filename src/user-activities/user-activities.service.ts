import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ActivityType } from '@prisma/client';
import {
  ExplanationReadDto,
  ReadExplanationDto,
  RegistertUserActivityDto,
  RevealAnswerDto,
  RevealedAnswerDto,
  UserActivityResponseDto,
} from './dto/update-user-activity.dto';
import { UserActivitiesRepository } from './repository/user-activities.repository';
import { ActivityService } from 'src/activity/activity.service';
import { ProgressService } from 'src/progress/progress.service';
import { Db } from 'src/progress/repository/progress.repository';
import {
  GradedLesson,
  WRONG_ANSWERS_TO_SEE_ANSWER,
  explanationFor,
  isRightAnswer,
} from './grading';
import { versionOf, whatWasSent } from './what-was-sent';

const canSeeAnswer = (wrongAnswers: number) =>
  wrongAnswers >= WRONG_ANSWERS_TO_SEE_ANSWER;

const isExplanation = ({ type }: { type: ActivityType }) =>
  type === ActivityType.explanation;

// What is kept for the totals stays out of the response: the app gets the
// answer's row as it always did.
const asTheAppKnowsIt = ({
  choice: _choice,
  attempt: _attempt,
  recordId: _recordId,
  recordVersion: _recordVersion,
  ...row
}: any) => row;

const ANSWER_NOT_OPEN_YET = `A resposta fica disponível depois de ${WRONG_ANSWERS_TO_SEE_ANSWER} tentativas.`;

@Injectable()
export class UserActivitiesService {
  constructor(
    private readonly activitiesService: ActivityService,
    private readonly userActivitiesRepository: UserActivitiesRepository,
    private readonly progressService: ProgressService,
  ) {}

  /**
   * Grades an answer and saves it, with which option it was: the totals of
   * GET /admin/lesson-answers are counted from that. The first right answer to a lesson earns
   * its reward, unless its answer was shown before; wrong answers and lessons
   * done again earn nothing. Any answer makes today a study day.
   */
  public async create(
    userId: number,
    createUserActivityDto: RegistertUserActivityDto,
  ): Promise<UserActivityResponseDto> {
    const { courseName, activityId, response } = createUserActivityDto;

    const activity = await this.activitiesService.getActivity(activityId);
    this.mustHaveAnAnswer(activity);
    const lesson = await this.lessonToGrade(courseName, activityId);

    const correct = isRightAnswer(
      activity.type,
      response,
      lesson.answer,
      lesson.other_answers,
    );
    const explanation = correct
      ? undefined
      : explanationFor(activity.type, response, lesson);
    const sent = whatWasSent(activity.type, response, lesson);

    // One answer at a time: of two right answers sent at the same moment,
    // the second must find the lesson already finished.
    return await this.progressService.oneAnswerAtATime(userId, async (tx) => {
      const earnsReward =
        correct && (await this.isFirstUnaided(userId, activity.id, tx));

      const userActivity = asTheAppKnowsIt(
        await this.userActivitiesRepository.saveUserActivity(
          correct,
          userId,
          activity,
          sent,
          tx,
        ),
      );
      // Counted after saving, so the third wrong answer counts itself.
      const { wrongAnswers } = await this.userActivitiesRepository.attempts(
        userId,
        activity.id,
        tx,
      );
      const progress = await this.progressService.recordAnswer(
        tx,
        userId,
        earnsReward,
      );

      return {
        ...userActivity,
        wrongAnswers,
        canSeeAnswer: canSeeAnswer(wrongAnswers),
        ...(explanation ? { explanation } : {}),
        progress,
      };
    });
  }

  /**
   * Shows the lesson's answer after enough wrong ones, and saves that it was
   * shown: the lesson is finished and earns nothing from then on. Asking
   * again, before any new answer, gives the same answer and saves nothing.
   */
  public async revealAnswer(
    userId: number,
    { courseName, activityId }: RevealAnswerDto,
  ): Promise<RevealedAnswerDto> {
    const activity = await this.activitiesService.getActivity(activityId);
    this.mustHaveAnAnswer(activity);
    const lesson = await this.lessonToGrade(courseName, activityId);
    if (!lesson.answer) {
      throw new NotFoundException('This lesson has no answer to show');
    }

    // Under the same lock as answers: a right answer sent at the same moment
    // is either rewarded and refuses the reveal, or comes after it, unrewarded.
    return await this.progressService.oneAnswerAtATime(userId, async (tx) => {
      const { wrongAnswers, answerShown } =
        await this.userActivitiesRepository.attempts(userId, activity.id, tx);
      const askedAgain = answerShown && wrongAnswers === 0;

      if (canSeeAnswer(wrongAnswers)) {
        await this.userActivitiesRepository.saveRevealedAnswer(
          userId,
          activity,
          versionOf(lesson),
          tx,
        );
      } else if (!askedAgain) {
        throw new ConflictException(ANSWER_NOT_OPEN_YET);
      }
      return { activityId, correctAnswer: lesson.answer, revealed: true };
    });
  }

  /**
   * Marks an explanation as read, which finishes it and opens the next
   * lesson. Reading earns nothing, the first time or again, and makes today a
   * study day. Only the first time is saved.
   */
  public async read(
    userId: number,
    { courseName, activityId }: ReadExplanationDto,
  ): Promise<ExplanationReadDto> {
    const activity = await this.activitiesService.getActivity(activityId);
    if (!isExplanation(activity)) {
      throw new BadRequestException('This lesson is not an explanation');
    }
    // Not found, too, when the document is gone from its collection.
    await this.activitiesService.getActivityByCourse(courseName, activityId);

    return await this.progressService.oneAnswerAtATime(userId, async (tx) => {
      const repository = this.userActivitiesRepository;
      if (!(await repository.wasRead(userId, activity.id, tx))) {
        await repository.saveRead(userId, activity, tx);
      }
      const progress = await this.progressService.recordAnswer(
        tx,
        userId,
        false,
      );
      return { activityId, finished: true, progress };
    });
  }

  // Before the document is read or anything is saved.
  private mustHaveAnAnswer(activity: { type: ActivityType }) {
    if (isExplanation(activity)) {
      throw new BadRequestException(
        'An explanation has no answer: mark it as read with POST /user-activities/read',
      );
    }
  }

  // Lesson documents have no fixed shape in MongoDB: grading reads these fields.
  private async lessonToGrade(courseName: string, activityId: string) {
    return (await this.activitiesService.getActivityByCourse(
      courseName,
      activityId,
    )) as GradedLesson;
  }

  private async isFirstUnaided(userId: number, activityId: number, tx: Db) {
    const repository = this.userActivitiesRepository;
    return (
      !(await repository.hasFinished(userId, activityId, tx)) &&
      !(await repository.wasRevealed(userId, activityId, tx))
    );
  }

  findAll() {
    return `This action returns all userActivities`;
  }

  findOne(id: number) {
    return `This action returns a #${id} userActivity`;
  }

  remove(id: number) {
    return `This action removes a #${id} userActivity`;
  }
}
