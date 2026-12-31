// Takes a new student through every beginner lesson, over HTTP, against an
// API with real databases. CI runs it (see .github/workflows/ci.yml), because
// the unit tests only have stand-ins for Prisma and MongoDB.
//   node test/smoke/lessons.mjs walk    signs up and does the whole course
//   node test/smoke/lessons.mjs empty   the same student finds no lessons
//   node test/smoke/lessons.mjs back    and finds them again, all finished
//   node test/smoke/lessons.mjs totals  the same student, made an admin in
//                                       between, reads the totals of answers
//   node test/smoke/lessons.mjs email   changes their email, so it goes last
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { lessonTemplates } = createRequire(import.meta.url)(
  '../../dist/publish/prisma/seed/lesson-templates.js',
);
const lessons = lessonTemplates.python.filter((l) => l.level === 'beginner');
const API = process.env.API_URL ?? 'http://127.0.0.1:8000';
const student = { email: 'smoke@example.com', password: 'fumaca123' };

let token;
const send = (method, path, body) =>
  fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body && JSON.stringify(body),
  });
const call = async (method, path, body, status = [200, 201]) => {
  let response = await send(method, path, body);
  // The API takes 300 requests a minute from one address. The course is
  // about 180, but it grows: past the limit, wait for the minute to end.
  for (let waits = 0; response.status === 429 && waits < 7; waits++) {
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    response = await send(method, path, body);
  }
  const text = await response.text();
  assert.ok(
    [status].flat().includes(response.status),
    `${method} ${path}: ${response.status} ${text}`,
  );
  return text ? JSON.parse(text) : null;
};
const course = () => call('GET', '/courses/active');

// The lesson whose answers are counted: the first with options. Four more
// students choose its first wrong option and then the right one, so with
// the one who does the whole course there are as many as a total needs.
const counted = lessons.find((l) => l.template_name === 'multiple_choice');
const [chosen, ...notChosen] = Object.keys(counted.record.mistakes).sort();
const others = [2, 3, 4, 5].map((n) => ({
  email: `smoke${n}@example.com`,
  password: student.password,
  username: `smoke.test${n}`,
}));

const signUp = async ({ username, ...account } = student) => {
  const { version } = await call('GET', '/privacy-policy');
  await call('POST', '/auth/register', {
    ...account,
    username: username ?? 'smoke.test',
    privacyPolicyVersion: version,
    profile: {
      programmingLanguage: 'Python',
      knowledge: 'BEGINNER',
      interests: ['ALGORITHMS'],
    },
  });
};

const doLesson = async (template, activityId) => {
  const lesson = { courseName: 'python', activityId };
  const seen = await call('GET', `/activities/python/${activityId}`);
  assert.equal(seen.question, template.question);
  assert.equal(seen.status, 'draft');
  for (const secret of [
    'answer',
    'other_answers',
    'explanations',
    'expected_error',
    'record',
  ]) {
    assert.ok(!(secret in seen), `${secret} was sent for ${template.question}`);
  }

  if (template.template_name === 'explanation') {
    // Whole: the code, what it shows, its variables, the error it stops with.
    assert.deepEqual(seen.steps, template.steps);
    await call('POST', '/user-activities', { ...lesson, response: 'x' }, 400);
    const read = await call('POST', '/user-activities/read', lesson);
    assert.equal(read.finished, true);
    assert.equal(read.progress.accumulatedDiamonds, 0);
    return;
  }
  if (template.template_name === 'code_organization') {
    const wrong = await call('POST', '/user-activities', {
      ...lesson,
      response: seen.code_lines.join('\n'),
    });
    assert.equal(wrong.correct, false);
    assert.ok(wrong.explanation, 'no explanation for the first order');
  }
  await call('POST', '/user-activities/read', lesson, 400);
  const right = await call('POST', '/user-activities', {
    ...lesson,
    response: template.answer,
  });
  assert.equal(right.correct, true, template.question);
  assert.equal(right.progress.accumulatedDiamonds, 10);
};

// A student is refused the totals. Then the other students answer.
const answerAsOthers = async () => {
  await call('GET', '/admin/lesson-answers', undefined, 403);
  const own = token;
  for (const other of others) {
    await signUp(other);
    const { email, password } = other;
    token = undefined;
    token = (await call('POST', '/auth/login', { email, password })).token;
    await call('GET', '/admin/lesson-answers', undefined, 403);
    const { referenceId } = (await course()).activities.find(
      (a) => a.name === counted.question,
    );
    const lesson = { courseName: 'python', activityId: referenceId };
    const wrong = await call('POST', '/user-activities', {
      ...lesson,
      response: counted.alternatives[chosen],
    });
    assert.equal(wrong.correct, false);
    // What is kept for the totals is not sent back.
    assert.ok(!('choice' in wrong) && !('attempt' in wrong));
    const right = await call('POST', '/user-activities', {
      ...lesson,
      response: counted.answer,
    });
    assert.equal(right.correct, true);
  }
  token = own;
};

const checkTotals = async () => {
  const totals = await call('GET', '/admin/lesson-answers');
  assert.equal(totals.minimumStudents, 5);
  const withAnswer = lessonTemplates.python.filter(
    (l) => l.template_name !== 'explanation',
  );
  // Every lesson that has an answer, once, at its version.
  assert.deepEqual(
    totals.lessons.map((l) => `${l.recordId} ${l.version}`).sort(),
    withAnswer.map((l) => `${l.record.id} ${l.record.version}`).sort(),
  );
  for (const lesson of totals.lessons) {
    if (lesson.recordId !== counted.record.id) {
      // One student answered it: too few, and no number says how many.
      assert.equal(lesson.tooFew, true, lesson.recordId);
      for (const number of ['students', 'rightFirstTry', 'wrongOptions']) {
        assert.ok(!(number in lesson), `${number} of ${lesson.recordId}`);
      }
    }
  }
  const {
    course: _course,
    type: _type,
    ...numbers
  } = totals.lessons.find((l) => l.recordId === counted.record.id);
  assert.deepEqual(numbers, {
    recordId: counted.record.id,
    version: counted.record.version,
    current: true,
    question: counted.question,
    tooFew: false,
    students: 5,
    firstTries: 5,
    rightFirstTry: 1,
    answerShown: 0,
    wrongOptions: [
      { option: chosen, firstTry: 4, anyTry: 4 },
      ...notChosen.map((option) => ({ option, firstTry: 0, anyTry: 0 })),
    ],
  });
  // Totals only: nothing of who answered.
  assert.ok(!/smoke|userId|email/.test(JSON.stringify(totals)));
};

// "Relatar um problema" with the real databases: the lesson is found in
// MongoDB, and the report is in the student's own copy of their data.
const reportProblems = async () => {
  const { activities } = await course();
  const { id } = await call('POST', '/problem-reports', {
    kind: 'lesson_error',
    text: 'Falta um parêntese.',
    screen: 'lesson',
    lessonId: activities[0].referenceId,
  });
  await call('POST', '/problem-reports', {
    kind: 'unclear',
    screen: 'account',
  });
  const mine = JSON.stringify(await call('GET', '/me/export'));
  assert.ok(id && mine.includes('Falta um parêntese.'));
};

const checkReports = async () => {
  const read = async () =>
    (await call('GET', '/admin/problem-reports')).reports;
  const [newest, first] = await read();
  assert.equal(newest.kind, 'unclear');
  assert.equal(newest.lessonRecordId, null);
  assert.equal(first.lessonRecordId, lessons[0].record.id);
  assert.equal(first.lessonVersion, lessons[0].record.version);
  // Once done, a report goes after the open ones.
  await call('PATCH', `/admin/problem-reports/${newest.id}`, {
    resolved: true,
  });
  assert.deepEqual(
    (await read()).map((report) => report.id),
    [first.id, newest.id],
  );
};

// The API of this job has no mail server, so its emails are in its log.
const lastCode = () =>
  [...readFileSync('api.log', 'utf8').matchAll(/Código: (\d{6})/g)].at(-1)?.[1];

// The email changes with the code, and the login with it.
const changeEmail = async () => {
  const email = 'smoke.new@example.com';
  const path = '/profile/me/email-change';
  await call('POST', path, { email });
  assert.equal((await call('GET', path)).pending.email, email);
  const code = lastCode();
  assert.ok(code, 'no code in the log');
  const wrong = code === '000000' ? '111111' : '000000';
  await call('POST', `${path}/confirm`, { code: wrong }, 400);
  await call('POST', `${path}/confirm`, { code });
  assert.equal((await call('GET', path)).pending, null);
  const { password } = student;
  await call('POST', '/auth/login', student, [401, 404]);
  token = (await call('POST', '/auth/login', { email, password })).token;
  assert.ok(token);
};

const mode = process.argv[2];
if (mode === 'walk') {
  await signUp();
}
token = (await call('POST', '/auth/login', student)).token;
assert.ok(token, 'no token');

if (mode === 'walk') {
  const { activities } = await course();
  assert.deepEqual(
    activities.map((a) => [a.name, a.type, a.status]),
    lessons.map((l) => [l.question, l.template_name, 'draft']),
  );
  for (const [index, template] of lessons.entries()) {
    const path = (await course()).activities;
    // Only the lessons done and the next one are open.
    assert.deepEqual(
      path.map((a) => a.enabled),
      path.map((_a, i) => i <= index),
    );
    await doLesson(template, path[index].referenceId);
  }
  await answerAsOthers();
  await reportProblems();
}
if (mode === 'totals') {
  await checkTotals();
  await checkReports();
}
if (mode === 'email') {
  await changeEmail();
}
const { activities } = await course();
const courses = await call('GET', '/courses');
// One course per language and level, even with two servers starting at once.
assert.equal(courses.length, 36);
assert.equal(new Set(courses.map((c) => `${c.language} ${c.level}`)).size, 36);
const summary = courses.find((c) => c.active);
if (mode === 'empty') {
  assert.deepEqual(activities, []);
  assert.deepEqual([summary.lessons, summary.finished], [0, 0]);
} else {
  assert.equal(activities.length, lessons.length);
  assert.ok(activities.every((a) => a.finished && a.enabled));
  assert.deepEqual(
    [summary.lessons, summary.finished],
    [lessons.length, lessons.length],
  );
}
console.log(`${mode}: ok, ${activities.length} lessons in the path`);
