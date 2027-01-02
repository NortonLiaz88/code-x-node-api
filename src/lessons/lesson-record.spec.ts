import { lessonObjectives } from '../../prisma/seed/lesson-objectives';
import { lessonTemplates } from '../../prisma/seed/lesson-templates';
import {
  LESSON_STATUSES,
  LESSON_STEPS,
  Lesson,
  LessonRecord,
  REVIEW_ROLES,
} from './lesson';
import {
  isMistake,
  isOfficial,
  isRealDate,
  mistakeKeysOf,
  whyNotOfficial,
} from './lesson-record';

const firstOf = (kind: Lesson['template_name']) =>
  lessonTemplates.python.find(({ template_name }) => template_name === kind);
const completion = firstOf('code_completion_exercise');
const explanation = firstOf('explanation');
const ordering = firstOf('code_organization');

// A record with everything the rule asks for, at version 2.
const ready = (changes: Partial<LessonRecord> = {}): LessonRecord => ({
  id: 'py-V2-1',
  objective: 'V2',
  step: 'predict',
  curriculum: ['CS2023 SDF-A.1'],
  reading: ['Think Python 3e, ch. 2'],
  mistakes: {
    b: 'progmiscon:VariablesHoldExpressions',
    c: 'teacher:Ana Souza',
    d: 'usp:P_V5',
  },
  writtenBy: 'AI draft',
  reviews: [
    {
      role: 'teacher',
      name: 'Ana Souza',
      date: '2027-02-01',
      version: 2,
      approved: true,
    },
    {
      role: 'accessibility',
      name: 'Bruno Lima',
      date: '2027-02-03',
      version: 2,
      approved: true,
    },
  ],
  trial: { date: '2027-02-10', note: 'Três estudantes; a pergunta mudou.' },
  status: 'official',
  version: 2,
  ...changes,
});
const withReview = (index: number, changes: object) => {
  const record = ready();
  record.reviews[index] = { ...record.reviews[index], ...changes };
  return record;
};

describe('whyNotOfficial', () => {
  it('finds nothing missing in a lesson with an approval of a teacher, an objective and sources', () => {
    expect(whyNotOfficial(ready())).toEqual([]);
    expect(isOfficial(ready())).toBe(true);
  });

  it('is not official by the rule alone: the status has to say so', () => {
    expect(isOfficial(ready({ status: 'reviewed' }))).toBe(false);
    expect(isOfficial(ready({ status: 'draft' }))).toBe(false);
  });

  it.each([
    ['no reviews', ready({ reviews: [] })],
    ['no teacher', ready({ reviews: ready().reviews.slice(1) })],
    ['a teacher who said no', withReview(0, { approved: false })],
    ['an approval of an earlier version', withReview(0, { version: 1 })],
    ['a later version than the approvals', ready({ version: 3 })],
    ['a teacher without a name', withReview(0, { name: undefined })],
    ['a blank name', withReview(0, { name: '  ' })],
    ['an approval without a date', withReview(0, { date: undefined })],
    [
      'an approval on a day that does not exist',
      withReview(0, { date: '2027-02-30' }),
    ],
    [
      'a student in the place of the teacher',
      withReview(0, { role: 'student' }),
    ],
    [
      'the teacher who wrote it approving it',
      ready({ writtenBy: 'Ana Souza' }),
    ],
    ['no objective', ready({ objective: null })],
    [
      'an unconfirmed mistake',
      ready({ mistakes: { b: 'usp:P_V5', c: 'unconfirmed' } }),
    ],
    [
      'a mistake with no known source',
      ready({ mistakes: { b: 'I think so' } }),
    ],
  ])('refuses official with %s', (_what, record) => {
    expect(whyNotOfficial(record)).not.toEqual([]);
    expect(isOfficial(record)).toBe(false);
  });

  it('says everything that is missing, in words', () => {
    const mistakes = {
      a: 'teacher:Ana Souza',
      c: 'unconfirmed',
      d: 'unconfirmed',
    };

    expect(
      whyNotOfficial(ready({ reviews: [], trial: undefined, mistakes })),
    ).toEqual([
      'no teacher approved version 2',
      'no source for the mistake of: c, d',
    ]);
  });

  // The owner decided it on 2026-12-31: they are welcome, and the launch
  // doesn't wait for them.
  it('does not wait for a review of accessibility or a trial with students', () => {
    const [teacher] = ready().reviews;

    expect(
      whyNotOfficial(ready({ reviews: [teacher], trial: undefined })),
    ).toEqual([]);
  });

  it('does not take a review of accessibility for the teacher', () => {
    const [, accessibility] = ready().reviews;

    expect(whyNotOfficial(ready({ reviews: [accessibility] }))).toEqual([
      'no teacher approved version 2',
    ]);
  });

  it('asks nothing about mistakes of a lesson that has no wrong option', () => {
    expect(whyNotOfficial(ready({ mistakes: {} }))).toEqual([]);
  });
});

describe('isRealDate', () => {
  it('takes a day that exists, written YYYY-MM-DD', () => {
    const dates = [
      '2026-12-31',
      '2028-02-29',
      '2027-02-29',
      '2027-13-01',
      '31/12/2026',
      '2026-12-31T10:00:00Z',
      '',
      undefined,
    ];
    expect(dates.map(isRealDate)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});

describe('isMistake', () => {
  it.each([
    'progmiscon:IfIsLoop',
    'usp:P_V5',
    'usp:OF2',
    'sorva:1',
    'sorva:162',
    'teacher:Ana Souza',
    'unconfirmed',
  ])('takes %s', (mistake) => {
    expect(isMistake(mistake)).toBe(true);
  });

  it.each([
    'progmiscon:',
    'usp:V5',
    'usp:P_V9',
    'usp:P_OF2',
    'usp:C_OF1',
    'sorva:',
    'sorva:0',
    'sorva:09',
    'sorva:163',
    'sorva:9 ',
    'openstax:1.2-q5',
    'teacher:',
    'teacher: ',
    'Unconfirmed',
    '',
    null,
  ])('refuses %p', (mistake) => {
    expect(isMistake(mistake)).toBe(false);
  });
});

describe('the record of every lesson', () => {
  const lessons = Object.entries(lessonTemplates).flatMap(([language, all]) =>
    all.map((lesson) => ({ language, lesson })),
  );
  const objectives = new Map(lessonObjectives.map((o) => [o.id, o]));

  it('has an id of its own, that says nothing of the content', () => {
    const ids = lessons.map(({ lesson }) => lesson.record.id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z]+-[A-Za-z0-9]+-\d+$/);
    }
  });

  it('names an objective of the course map, with its curriculum and reading', () => {
    expect(objectives.size).toBe(lessonObjectives.length);
    for (const { lesson } of lessons) {
      const { objective, curriculum, reading } = lesson.record;
      if (objective === null) {
        // Only a course that has no map yet.
        expect(lesson.level).not.toBe('beginner');
        continue;
      }
      expect(objectives.has(objective)).toBe(true);
      expect(curriculum).toEqual(objectives.get(objective).curriculum);
      expect(reading).toEqual(objectives.get(objective).reading);
      expect(curriculum.length).toBeGreaterThan(0);
      expect(reading.length).toBeGreaterThan(0);
    }
  });

  it('names the mistake behind every wrong option, or first line out of place', () => {
    for (const { lesson } of lessons) {
      const { mistakes } = lesson.record;

      expect({
        id: lesson.record.id,
        of: Object.keys(mistakes).sort(),
      }).toEqual({ id: lesson.record.id, of: mistakeKeysOf(lesson) });
      for (const mistake of Object.values(mistakes)) {
        expect(isMistake(mistake)).toBe(true);
      }
    }
  });

  it('says its step, status, version and who wrote it', () => {
    for (const { lesson } of lessons) {
      const { step, status, version, writtenBy } = lesson.record;

      expect(LESSON_STEPS).toContain(step);
      expect(LESSON_STATUSES).toContain(status);
      expect(Number.isInteger(version) && version >= 1).toBe(true);
      expect(writtenBy.trim()).not.toBe('');
      expect(step === 'explain').toBe(lesson.template_name === 'explanation');
      expect(step === 'order').toBe(
        lesson.template_name === 'code_organization',
      );
    }
  });

  it('has reviews and a trial with real dates, of versions that existed', () => {
    for (const { lesson } of lessons) {
      const { reviews, trial, version } = lesson.record;

      for (const review of reviews) {
        expect(REVIEW_ROLES).toContain(review.role);
        expect(isRealDate(review.date)).toBe(true);
        expect(typeof review.approved).toBe('boolean');
        expect(review.version >= 1 && review.version <= version).toBe(true);
        // A teacher or a person who knows autism signs with their name.
        if (review.role !== 'student') {
          expect(review.name?.trim()).toBeTruthy();
        }
      }
      if (trial) {
        expect(isRealDate(trial.date)).toBe(true);
        expect(trial.note.trim()).not.toBe('');
      }
    }
  });

  it('is official, or reviewed, only with what the rule asks for', () => {
    for (const { lesson } of lessons) {
      const { record } = lesson;
      if (record.status === 'official') {
        expect({ id: record.id, missing: whyNotOfficial(record) }).toEqual({
          id: record.id,
          missing: [],
        });
      }
      // Reviewed: a teacher approved this version. The rest may be to come.
      if (record.status === 'reviewed') {
        expect(whyNotOfficial(record)).not.toContain(
          `no teacher approved version ${record.version}`,
        );
      }
    }
  });
});

describe('mistakeKeysOf', () => {
  it('lists the wrong options, the positions of an ordering lesson, or nothing', () => {
    expect(mistakeKeysOf(completion)).toEqual(['a', 'c', 'd']);
    expect(mistakeKeysOf(explanation)).toEqual([]);
    expect(mistakeKeysOf(ordering)).toEqual(['1', '2']);
  });
});
