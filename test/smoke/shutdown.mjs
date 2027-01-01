// Asks an API to stop (SIGTERM, as Docker does) in the middle of a tutor's
// answer: the student still gets the whole answer, and then the API ends by
// itself. It starts its own API and a stand-in for the tutor, and needs the
// built code and the databases of DATABASE_URL and MONGO_URL.
//   node test/smoke/shutdown.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 8010;
const API = `http://127.0.0.1:${PORT}`;
const ANSWER_MS = 4_000;

// Writes the first words at once and the rest after ANSWER_MS.
const tutor = createServer(async (request, response) => {
  request.resume();
  if (request.url !== '/response/stream') return response.end();
  const event = (name, data) =>
    response.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  event('delta', { text: 'first ' });
  await sleep(ANSWER_MS);
  event('delta', { text: 'last' });
  event('done', { messages: [{ answer: 'first last', tooltip: [] }] });
  response.end();
});
tutor.listen(0, '127.0.0.1');
await once(tutor, 'listening');

const api = spawn('node', ['dist/main'], {
  env: {
    ...process.env,
    PORT: String(PORT),
    TUTOR_URL: `http://127.0.0.1:${tutor.address().port}`,
  },
  stdio: ['ignore', 'ignore', 'inherit'],
});
const ended = once(api, 'exit');

try {
  for (let tries = 0; ; tries++) {
    if (await fetch(`${API}/privacy-policy`).catch(() => null)) break;
    assert.ok(tries < 60 && api.exitCode === null, 'the API did not start');
    await sleep(500);
  }

  let token;
  const call = async (method, path, body) => {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body && JSON.stringify(body),
    });
    assert.ok(response.ok, `${method} ${path}: ${response.status}`);
    return response;
  };
  const json = async (...args) => (await call(...args)).json();

  const id = randomUUID().slice(0, 8);
  const account = { email: `stop-${id}@example.com`, password: 'fumaca123' };
  const { version } = await json('GET', '/privacy-policy');
  await call('POST', '/auth/register', {
    ...account,
    username: `stop.${id}`,
    privacyPolicyVersion: version,
    profile: {
      programmingLanguage: 'Python',
      knowledge: 'BEGINNER',
      interests: ['ALGORITHMS'],
    },
  });
  token = (await json('POST', '/auth/login', account)).token;
  const chat = await json('POST', '/chat/start-session');

  const answer = await call('POST', '/chat/send-message/stream', {
    referenceId: chat.referenceId,
    message: 'What is a variable?',
  });
  let text = '';
  let askedAt;
  for await (const chunk of answer.body.pipeThrough(new TextDecoderStream())) {
    text += chunk;
    if (!askedAt && text.includes('first ')) {
      askedAt = Date.now();
      api.kill('SIGTERM');
    }
  }
  assert.ok(Date.now() - askedAt > ANSWER_MS / 2, 'the answer did not wait');
  assert.match(text, /event: done/, text);
  console.log('ok: the answer came whole after the API was asked to stop');

  const late = sleep(10_000, 'late', { ref: false });
  assert.notEqual(await Promise.race([ended, late]), 'late', 'still running');
  console.log(
    `ok: the API ended ${Date.now() - askedAt} ms after it was asked`,
  );
} finally {
  api.kill('SIGKILL');
  tutor.close();
  tutor.closeAllConnections();
}
