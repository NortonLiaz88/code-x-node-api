// Takes a new student through every beginner lesson, over HTTP, against an
// API with real databases. CI runs it (see .github/workflows/ci.yml), because
// the unit tests only have stand-ins for Prisma and MongoDB.
//   node test/smoke/lessons.mjs walk    signs up and does the whole course
//   node test/smoke/lessons.mjs empty   the same student finds no lessons
//   node test/smoke/lessons.mjs back    and finds them again, all finished
import assert from 'node:assert/strict';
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

const signUp = async () => {
  const { version } = await call('GET', '/privacy-policy');
  await call('POST', '/auth/register', {
    ...student,
    username: 'smoke.test',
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
