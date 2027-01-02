# CodeX API

CodeX (**CodeXLogi** in the store and in every text a student reads) is a calm, accessible mobile app to learn programming, made for autistic students first and open to anyone. It has short lessons, a study schedule, a customizable interface and an LLM tutor. It was presented at SBIE 2024: [CodeX: ambiente virtual de aprendizagem em programação, integrado à LLM, para auxiliar estudantes com TEA](https://doi.org/10.5753/sbie.2024.242533).

This repository is the core API. CodeX has three repositories:

| Repository | What it is |
| --- | --- |
| [code-x](https://github.com/NortonLiaz88/code-x) | React Native app (Android and iOS) |
| [code-x-node-api](https://github.com/NortonLiaz88/code-x-node-api) | This NestJS API: auth, profile, courses, lessons, schedule, store, chat |
| [code-x-ai](https://github.com/NortonLiaz88/code-x-ai) | FastAPI tutor service that talks to the language model |

## How the pieces connect

```
app ──HTTP──▶ API ──HTTP──▶ tutor ──▶ LLM (local Ollama model)
               │               │
               ├── PostgreSQL  └── MongoDB (tutor sessions, db "codex")
               ├── MongoDB (lesson templates, db "db")
               └── MinIO (APK download and media)
```

- **PostgreSQL** (Prisma): users, profiles, preferences, courses, activities, progress, schedules, store items and purchases.
- **MongoDB**: lesson templates, one collection per language (`python`, `java`, ...) in the `db` database. On startup and every 12 hours the API copies new templates into the Postgres `Activity` table, with their `position` (see Lessons); a template that can't be copied is logged and skipped. Tutor chat sessions live in the `codex` database (`TUTOR_SESSIONS_DB`): the API creates the session when a chat starts and the tutor appends the messages, so both must use the same database.
- **MinIO**: the APK served at `GET /app`, and media.
- **Tutor**: the API forwards chat messages to `POST {TUTOR_URL}/response` and gets back `{ messages: [{ answer, tooltip }] }`, where `tooltip` holds the quick replies. If the tutor can't be reached (retried once), stays silent longer than `TUTOR_TIMEOUT_MS`, or fails, the chat answers `503` with `{ error: 'TUTOR_UNAVAILABLE', reason, message }`, where `message` is ready to show the student; a streamed answer ends with an `error` event carrying the same `reason` and `message`. Every question sent to the tutor is recorded in `TutorMetric` (outcome, latency, time to first text for streams, answer length, provider and model); admins read a day's numbers at `GET /admin/tutor-metrics?date=YYYY-MM-DD` (UTC, default today). The row is saved when the question is asked (outcome `asking`, left out of the admin numbers) and completed when it ends. A row left `asking` by a restart of the API in the middle of an answer stays that way: it is never cleaned up, and it counts as one of that student's questions of that day.
- **Tutor limits**: a question has at most 4000 characters (`MAX_QUESTION_LENGTH` in `src/service/chat/tutor-limits.ts`, the same as in code-x-ai); a longer one gets a `400` that names the `message` field. Each student can ask `TUTOR_DAILY_QUESTIONS` questions a day (default 50, `0` for no limit). The day is the date in `America/Sao_Paulo`, and the count is the student's `TutorMetric` rows of that day, on both routes together, counting the ones the tutor worked on: answered, being answered, or left by the student in the middle of the answer (a question the tutor failed to answer or took too long with is not counted, so trying again costs nothing; all of them together stop at twice the limit), so it survives a restart and holds with more than one API server. Past it, `POST /chat/send-message` and `POST /chat/send-message/stream` answer `429` with `{ error: 'TUTOR_DAILY_LIMIT', message }` before anything is saved or the tutor is called; the streaming route answers it as plain JSON, not as a stream. A question sent again with a `clientMessageId` that already has an answer still gets that answer. From 10 questions left down to 0, an answer (plain, or the stream's `done` event) carries `questionsLeft`, so the app can say it before the last one. Two more limits answer `429` the same way, each with its own `error` and a `message` ready to show: a student can have 3 questions being answered at the same time (`TUTOR_AT_ONCE_LIMIT`), and everyone together can ask `TUTOR_TOTAL_DAILY_QUESTIONS` questions a day (`TUTOR_TOTAL_LIMIT`, default 1000, `0` for no limit). That total is one number a day in `TutorDay`, with nothing about who asked; a question that never reached the tutor is taken off it.

Swagger docs are at `http://localhost:8000/docs` once the API is running. In production they are off; there, `/guide/api` shows the public routes (see The site).

## Run the whole stack locally

You need Docker with Compose. Ollama uses the NVIDIA GPU through the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html); on a machine without one, delete the `deploy` block of the `ollama` service.

```bash
git clone https://github.com/NortonLiaz88/code-x-node-api.git
git clone https://github.com/NortonLiaz88/code-x-ai.git   # next to the API

cd code-x-ai && cp .env.example .env    # set API_KEY (Groq)
cd ../code-x-node-api && cp .env.example .env   # set the secrets below

docker compose up --build
```

The API container applies migrations and runs the seed before starting, so the first start takes a while. When it logs `Nest application successfully started`, the stack is ready:

| Service | URL (localhost only) |
| --- | --- |
| API | http://localhost:8000 (Swagger at `/docs`) |
| Tutor | http://localhost:8001 |
| PostgreSQL | `localhost:5432`, user, password and database `codex` |
| MongoDB | `localhost:27017` |
| MinIO | API `localhost:9000`, console http://localhost:9001 |
| Ollama | http://localhost:11434 |

Log in with `student@codex.local` or `admin@codex.local`, password `codex123` (or `SEED_PASSWORD`). To use it from a phone on the same Wi-Fi, set `API_BIND=0.0.0.0` in `.env` (the API is bound to `127.0.0.1` otherwise), restart with `docker compose up`, and point the app's `API_URL` at `http://<your machine's LAN IP>:8000`. Only the API is opened this way; the databases, MinIO and the tutor stay on `127.0.0.1`.

The tutor uses a local model through Ollama (`LLM_PROVIDER=ollama`, `LLM_MODEL=qwen2.5:7b` by default, set in this repo's `.env`). On the first start the `ollama-pull` service downloads the model (about 5 GB) before the tutor starts; later starts reuse it from the `ollama-data` volume. To use Groq instead, set `LLM_PROVIDER=groq` and `LLM_MODEL` to a Groq model in this repo's `.env`, and `API_KEY` in `code-x-ai/.env`; the model pull is then skipped.

To start from scratch, `docker compose down -v` removes the data volumes.

### Seed data

`yarn seed` (run automatically by compose) is safe to run again. It creates:

- one course per language and level (sign-up finds the student's course by language and level, not by id),
- the store items,
- a demo student and a demo admin with profile, progress, schedule and preferences,
- the Python lessons of `prisma/seed/lesson-templates.ts` in MongoDB, drafts included, for the beginner and intermediate courses, in the order they are written. It writes them the way a server does (see Publishing): lessons seeded earlier are found again and brought up to date, without a second copy of any.

Never run it on a server: the demo users have a public password. A server gets its courses and lessons from publishing.

To make an existing user an admin: `yarn admin:grant someone@example.com`, then log in again.

### Sessions

`POST /auth/login` answers with an access token (1 hour) and a refresh token (30 days, `REFRESH_TOKEN_DAYS`); `POST /auth/refresh-token {refreshToken}` trades the refresh token for a new pair. The access token says only who it is for: the user's id, role and profile id, and which login and password version it comes from.

- A refused login answers `404` with one message, `Email ou senha não conferem.`, whether the email or the password is wrong, and does the same work in both cases.
- A student stays signed in for 180 days after typing the password (`REFRESH_MAX_AGE_DAYS` in `src/infra/cryptography/session.ts`), as long as the app is opened at least once every 30 days: each use of the refresh token gives a new one for 30 more days. After that the app asks for the password again.
- When a refresh is refused the answer is `401` with `{ error, message }`, where `message` is ready to show: `SESSION_ENDED` when the password changed or the account no longer exists (the two answer the same), `SESSION_EXPIRED` when the login or the refresh token is too old.
- When the password or the email changes, the student's other sessions end: their refresh tokens answer `SESSION_ENDED`, and their access tokens stop within the hour. Changing it in the app (`PATCH /profile/me/password`, `POST /profile/me/email-change/confirm`) keeps the session that changed it. A reset by email, or an admin setting the password, ends them all. `User.tokenVersion` counts the changes, and a refresh token works only with the number it was issued with. An admin who corrects an email (`PUT /users/:id`) ends no session.
- A deleted account can't refresh, and neither can a token older than the account that has its id (ids can be given again after the database is restored).
- Changing the email (asking for the code and typing it), username, phone or password, changing the course, starting a conversation with the tutor, reporting a problem, `GET /me/export`, `DELETE /me` and every admin route read the account again: an access token from a session that is over gets `401` `SESSION_ENDED` there, without waiting for the hour. `GET /profile/me` answers the same once the account is deleted.
- The session that changes the password or the email is kept by its login, so any copy of that login's refresh token is kept with it; telling the two apart needs the app to take a new pair of tokens when it changes one of them.

### Google, GitHub and Facebook

A student can sign in and sign up with the three. The API talks to them, so the app has none of their libraries and none of their keys:

1. `GET /auth/social` answers `{providers}`, the ones that are on.
2. `POST /auth/social/:provider/start` answers `{url, secret}`. The app opens `url` in the browser and keeps `secret`.
3. The provider sends the browser to `GET /auth/social/:provider/callback`, a page that opens `codex://social-login?code=…` (or `?error=cancelled`, `?error=failed`).
4. `POST /auth/social/finish {secret, code}` answers a `status`:
   - `signed_in`, with the same tokens as a login;
   - `account_exists`, with the account's `email` and how it is opened (`entersWith`). `POST /auth/social/link {secret, password}` links the two and signs in;
   - `new_account`, with the `email` the provider gave, or `null`. `POST /auth/social/register` takes `secret` and the body of `/auth/register` without the password, and signs in.

The rules, each with a test in `test/social-login.e2e-spec.ts`:

- **Who it is** comes from the provider's own id for the account, never from the email. An account with the same email is opened only after its password is typed once, because sign-up checks no email. An email tells the account's owner that a provider was linked.
- **The code alone does nothing, and neither does the secret**: a link sent by someone else, or another app that listens to `codex://`, has only one of the two. Each works once. The provider's page waits 15 minutes, and the password or the sign-up 60. After that the answer is `410` `SOCIAL_LOGIN_EXPIRED`.
- **An account without a password** has `hasPassword: false` in `GET /profile/me`, and no password opens it. "Esqueci minha senha" gives it one.
- **A new password by email, or from an admin, unlinks the three.** Whoever reads the email owns the account, and someone else may have made it with their own Google. Changing the password in the app keeps them.
- The provider's access token is used once and never stored. What is left of a trip (`SocialAttempt`) is deleted within two hours.

To turn one on, create an app at the provider with this callback address, and put its two keys and `PUBLIC_API_URL` in `.env`:

| Provider | Where | Callback address |
| --- | --- | --- |
| Google | [Google Cloud console](https://console.cloud.google.com/auth/clients), client of type "Web application" | `https://api-codex.coffelabs.com.br/auth/social/google/callback` |
| GitHub | [Developer settings](https://github.com/settings/applications/new), OAuth app | `https://api-codex.coffelabs.com.br/auth/social/github/callback` |
| Facebook | [Meta for Developers](https://developers.facebook.com/apps), Facebook Login, permission `email` | `https://api-codex.coffelabs.com.br/auth/social/facebook/callback` |

Google and Facebook also ask for the privacy policy (`/privacy`), and Facebook for the data deletion page (`/delete-account`). Google has to be "In production" and Facebook "Live", or only the accounts listed as testers can sign in.

### Password reset

`POST /auth/forgot-password {email}` emails a link to `RESET_PASSWORD_URL`. In production that is `GET /reset-password`, a page with a button that opens the app (`codex://reset-password?token=…`), because Gmail doesn't make a link of a `codex://` address. The token goes after a `#` there, which a browser doesn't send, so it stays out of every log on the way. The request always answers 202 with the same message, so it doesn't reveal who has an account. The link works once, for 30 minutes (`RESET_TOKEN_TTL_MINUTES`), and asking again cancels the earlier link. One mailbox gets 5 links in an hour and 10 in a day, counted apart from the codes of an email change, since anyone can ask for a link; past that nothing is sent, the last link still works, and the answer is the same. `POST /auth/reset-password {token, password}` sets the new password (204), or answers 400 for an unknown, used or expired link. When a student can't reach their email, an admin can call `POST /admin/users/:id/password {password}`. New passwords follow the login rule: at least 6 characters and one number.

In compose the emails go to Mailpit; read them at http://localhost:8025. Without `SMTP_URL`, emails are written to the API log, except in production: there none is sent, and the log says so when the API starts.

### Email change

The email is the login, so changing it needs a code sent to the email the account has now: whoever only holds a phone that is signed in can't move the account to another address.

1. `POST /profile/me/email-change {email}` checks the new email as sign-up does (400 for something that isn't an email or is the account's own, 409 for one another account has, both with `fields` naming `email`), sends a 6-digit code to the **current** email and answers `{email, sentTo, expiresAt}`: the new email, the current one masked (`a***@example.com`) and when the code stops working. The email says what was asked, the new address, that the code works for 15 minutes and once, and that someone who didn't ask can ignore it and should change the password.
2. `POST /profile/me/email-change/confirm {code}` changes the email and answers `{email}`. The student's other sessions end and the one that sent the code stays (see Sessions); a password reset link of the account stops working; both addresses get a short message, and the one to the old address says where to write if it wasn't them (`SUPPORT_EMAIL`). A message that can't be sent is logged and changes nothing.
3. `GET /profile/me/email-change` answers `{pending}`: the same three values while a code can still be typed, or `null`. The app asks it when the screen opens, so a student who went to read the email comes back to the step they were on.

The rules, each with a test:

- **The code** is kept only as a keyed hash (HMAC-SHA256 with a key made from `JWT_SECRET_KEY`), of the code together with the account and the new email, so it works for that address only. It works for 15 minutes and once. An account has one code at a time: asking again ends the earlier one, and the database refuses a second (a unique index with a condition, in the migration `email_change`).
- **5 tries** per code, right or wrong; then the code is dead and the answer says to ask for another. A try is counted in the same `UPDATE` that checks it may be made, before the code is looked at, so tries sent together can't pass 5; a check in the database refuses a sixth. A wrong code answers 400 with `fields` naming `code` and how many tries are left. Something that isn't 6 digits is refused before that and is not a try.
- **Limits.** A student gets 5 codes in an hour and 10 in a day, and so does a mailbox, whatever account asks: sign-up checks no email, so an account can be made with someone else's address, asked for codes, deleted and made again. The mailbox is counted in `EmailCodeSent` by a keyed hash of its address, with no account. Password links are counted apart: anyone can ask for one, and that must not use up a student's codes. Past a limit the answer is `429` `{error: 'EMAIL_CODE_LIMIT', message}`, which says whether to wait an hour or 24 hours, and the code that already arrived keeps working. Besides, each student gets 5 requests for a code and 10 tries a minute.
- **When the email can't be sent** (no `SMTP_URL` in production, or the mail server fails) the answer is `503` `{error: 'EMAIL_NOT_SENT', message}`, with a text for the student. The new code is deleted and not counted, and the earlier code, which did arrive, works again.
- **When someone else got the email meanwhile**, typing the code answers the 409 of sign-up, naming `email`, and the code is over.
- `PATCH /profile/me` no longer changes the email: the account's own email passes, because older versions of the app send it, and any other gets a 400 naming `email`, with a text that says to update the app.
- An admin can still correct the email of a student who lost the old address, with `PUT /users/:id`. That also ends the account's reset link and code, which went to the old address.
- Requests and counts are deleted a day after they were made (every hour, `EmailChangeService.forgetOld`).

`test/smoke/email-change.sh` tries the same statements on a real PostgreSQL, where requests really arrive together: 20 tries at once count 5, one code typed twice at once is used once, two requests at once leave one code alive.

### Sign-up

`POST /auth/register` stores sign-up steps 1 to 5 from the requirements (RF-16) in one call: account (`email`, `username`, `password`, optional `phoneNumber`), then `profile.programmingLanguage`, `profile.knowledge` (`NOVICE`, `BEGINNER`, `MIDDLE` or `PROFICIENT`), `profile.interests` (a list) and an optional `profile.motivation` of up to 500 characters. Step 6, `schedule`, is optional until MVP 3. Invalid fields get a 400 that names them, and an email, username or phone number someone already has gets a 409 that names every taken field (see Field errors). `GET /profile/me` returns the same values.

### Lessons

**Courses.** A course is a language and a level (`beginner`, `intermediate` or `advanced`), and a student has one active course. Sign-up enrols them in the course of the language they chose and the level their `knowledge` gives (`MIDDLE` is intermediate, `PROFICIENT` advanced, the others beginner). If the database has no such course (a seed that didn't finish), sign-up creates it, empty, rather than fail or put the student somewhere they didn't choose. Only Python has lessons for now.

- `GET /courses` lists every course as `{id, name, language, level, lessons, finished, active}`, by language and then level, always in the same order. `lessons` is how many lessons it has, `finished` how many of them this student finished (answered right, saw the answer, or read, for an explanation), and `active` marks their course.
- `PUT /courses/active {language, level}` makes that course the active one and answers like `GET /courses/active`. `language` and `level` are written as `GET /courses` writes them (`CPlusPlus`, not `C++`). An unknown value gets a 400 with field errors, a course that doesn't exist a 404 with a message ready to show.
- Nothing is lost by changing: each course the student used keeps its own enrolment (`UserCourse`) with its answers, and coming back finds them. Diamonds, XP and study days belong to the student, not to a course. Choosing the active course again changes nothing.
- A change runs under the same per-student lock as answers, and the database allows one active enrolment per student (a unique index on `UserCourse.userId` where `active`, created by the migration `course_by_choice` because Prisma's schema can't describe it). An answer always goes to the student's enrolment in the lesson's course, so one that arrives while the course is changing is saved once, where it belongs.
- The profile's `activeProgrammingLanguage`, which the Account screen shows, follows the active course, and the language joins `programmingLanguages`. `knowledgeLevel` stays what the student said at sign-up. The tutor is not told the language or the level, so nothing changes there.

**Order.** `GET /courses/active` returns the student's course with its lessons in order, each with `enabled`, `finished`, `revealed` and `status` (`draft` or `official`, so the app can mark a draft). A course with no lessons answers 200 with `activities: []`. A lesson document in MongoDB may have a whole number `position`; the lesson sync copies it to `Activity.position` and follows it when the document changes (or loses it). Lessons come by `position`, then the ones without it, by id, which is the order they always had. Two lessons with the same position come by id. The document's `topic` is copied the same way: its English name, such as `Control Structures`, or null. The app groups the path by it, so lessons of a topic should come together.

A lesson's `type` is `multiple_choice`, `code_completion_exercise`, `code_organization` (put the lines in order) or `explanation` (something to read); it is the document's `template_name`.

`GET /activities/:course/:id` returns one lesson, without its `answer`, `other_answers`, `explanations`, `expected_error` or `record`, and with `status`: `official`, or `draft` for anything else. `POST /user-activities {courseName, activityId, response}` grades an answer (`activityId` is the lesson's reference id):

- In code completion, spaces don't count, because the app joins the words. In multiple choice, `response` is the text of the option. In code ordering it is the lines in the student's order, joined with `\n` (see Code ordering).
- A right answer finishes a lesson and opens the next one. After a wrong one the student can try again.
- The first right answer earns the reward (10 diamonds and 20 XP). Wrong answers, and lessons done again, earn nothing. Two answers sent at the same moment are handled one after the other, so a lesson is rewarded once.
- The response never holds the right answer. It holds `wrongAnswers`, the wrong answers to this lesson since the student last got it right or saw the answer (the one just sent included), and `canSeeAnswer`, true from the third on.
- After a wrong answer it also holds `explanation`, when the lesson has one for the option that was sent: a short text saying why that option doesn't fit.

**Seeing the answer.** `POST /user-activities/answer {courseName, activityId}` answers 200 with `{activityId, correctAnswer, revealed: true}` once `canSeeAnswer` is true, and 409 before that. It is saved as a `UserActivity` row with `revealed` true, which is not an answer: it doesn't count in `exercises` or `done`, and isn't a study day. From then on:

- the lesson is `finished` and the next one opens;
- the lesson earns no diamonds or XP, even when the student answers it right later. What a lesson earned before its answer was shown is kept;
- `revealed` in `GET /courses/active` is true until the student answers the lesson right;
- the count of wrong answers starts again. Asking a second time before sending a new answer (a lost response) returns the same answer and saves nothing.

It runs under the same per-student lock as answers, so a right answer and a request to see the answer sent at the same moment can't end as a rewarded lesson whose answer was shown.

**Explanations.** A lesson document in MongoDB may have `explanations: {letter: text}`, with one entry per wrong option and none for the right one, in Portuguese: one or two calm sentences about that option that don't name the right one. Multiple choice finds the option whose text was sent; code completion finds the option with the same words, ignoring spaces. A lesson without them works as before, with no `explanation`. The seeded lessons have them (`prisma/seed/lesson-templates.ts`), a test checks that every wrong option has one and the right option has none, and `yarn seed` adds them to seeded lessons already in the database.

**What does this code show?** A multiple choice lesson with `options_are_output: true` asks what its program prints: every option is a whole screen, with its line breaks, and the app draws it as one. It is graded like any multiple choice, and an app that doesn't know the mark shows plain options. The right option must be exactly what the program prints: a test runs each seeded one with `python3` and compares.

A multiple choice lesson about a program that stops with an error has `expected_error`: the last line of the message, exactly as Python writes it (`TypeError: can only concatenate str (not "int") to str`). It is for the tests, which run the program and compare, and is never sent to the student.

**Code ordering.** A `code_organization` document has the `question` (it says what the finished program shows), `code_lines` (3 to 6 lines in the order the student first sees them, never a right one; the indentation is part of a line), `answer` (the finished program: the same lines joined with `\n`), `expected_output` (what it prints, without the last line break) and, when two lines can swap and the program shows the same, `other_answers`. `GET /activities/:course/:id` sends `code_lines` and `expected_output`.

- A response is right when it equals `answer` or one of `other_answers` line by line. Spaces at the end of a line and `\r` are ignored; indentation counts. Two equal lines can take each other's place.
- `explanations` is `{position: text}`, by the position, from 1, of the first line that isn't in its place, up to the line before the last. With `other_answers`, the position is counted against the right order that agrees with the response for the longest. A response whose lines aren't exactly the lesson's is wrong, with no `explanation`.
- `POST /user-activities/answer` works as for the other kinds: `correctAnswer` is `answer`, with its line breaks and indentation.
- A test runs every order of the lines of each seeded lesson with `python3`: the right ones must print `expected_output`, and every other one must fail or print something else, so no program that works is graded as wrong.

**Explanations to read.** An `explanation` document has the `question` (its title, and its name in the path) and 2 to 4 `steps`: `{title, text, code?, output?, variables?}`. `text` is one or two sentences of up to 160 characters, with backticks around code and no other markdown; `code` is fenced markdown like the code of the other lessons; `output` is what it prints, without the last line break, and is left out when it prints nothing; `variables` is `[{name, value}]`, the variables after the code ran, as Python's `repr` shows them. A step whose program stops with an error has `error`, the last line of the message as Python writes it; `output` is then what was shown before it stopped, and there are no `variables`. A test runs the code of each seeded step and compares both. `GET /activities/:course/:id` sends all of it.

- `POST /user-activities/read {courseName, activityId}` answers 200 with `{activityId, finished: true, progress}`. The explanation is `finished` and the next lesson opens. It is saved as a `UserActivity` row that is not an answer (`correct` and `revealed` false): it doesn't count in `exercises` or `done`.
- Reading earns no diamonds or XP, and makes the day a study day. Reading again answers the same and saves nothing but the study day. `progress` has the shape of the one in `POST /user-activities`.
- 400 for a lesson that isn't an explanation. `POST /user-activities` and `POST /user-activities/answer` answer 400 for an explanation, and save nothing.

**New lessons in a path already in use.** A finished lesson stays open to do again whatever comes before it, so a lesson added before it locks nothing the student had done. The first lesson they hadn't finished waits for the new one before it, as for any student.

**The lessons that exist.** Units 1 to 3 of the beginner Python course (`On the Screen`, `Values and Operations` and `Variables`, the `topic` of their lessons) have 37 lessons, written for the 11 objectives a teacher approved on 2026-12-31. After them come 5 older drafts of later units and 2 of the intermediate course. Besides running every program, tests check for units 1 to 3 that:

- a program uses only what the path has taught until its unit, and nothing here uses what comes after unit 3 (`input`, `if`, `for`, `int()`, `//` and the like), also in a wrong option;
- every objective has at least two lessons of different kinds, and an explanation before its first question;
- a finished code completion program runs, and no other words of the app's word bank spell the answer or make a program that does the same;
- in "which of these lines" lessons only the right line shows what is asked, and in the lessons about names only the right name is accepted;
- the right option is under each letter between 10 % and 40 % of the time, and is rarely the longest;
- a line of code has at most 34 characters.

**The record.** Each lesson in `prisma/seed/lesson-templates.ts` has a `record`, which says what it is based on and who approved it ([how lessons are made](https://github.com/NortonLiaz88/code-x/blob/main/docs/lessons/README.md)):

| Field | What it holds |
| --- | --- |
| `id` | Its own, and it never changes: a published lesson is found again by it |
| `objective` | An id from `prisma/seed/lesson-objectives.ts`, which copies the course map in code-x; `null` only in a course that has no map yet |
| `step` | `explain`, `predict`, `investigate`, `complete`, `order` or `look-back` |
| `curriculum`, `reading` | Those of the objective |
| `mistakes` | The mistake behind each wrong option, by its letter, or by the position of the first line out of place in code ordering: `progmiscon:Name`, `usp:P_V5`, `sorva:9`, `teacher:<name>`, or `unconfirmed` |
| `writtenBy`, `reviews`, `trial` | Who wrote it; each review as `{role, name, date, version, approved}` with the role `teacher`, `accessibility` or `student`; the trial with students as `{date, note}` |
| `status`, `version` | `draft`, `reviewed`, `official` or `withdrawn`; the version goes up by one when the question, the code, an option or an explanation changes |

The catalogues are [Progmiscon](https://progmiscon.org/misconceptions/Python/), the one of [IME-USP](https://arxiv.org/abs/2104.12542) (`usp`, by its code) and Table A.1 of [Sorva's thesis](https://aaltodoc.aalto.fi/handle/123456789/3534) (`sorva`, by its number). An entry counts only when it describes the same mistake as the option. A wrong option in a textbook doesn't: it shows that an author found it plausible, not that students make it. Naming a source changes nothing the student sees, so the version stays.

Tests check that every id is its own, every objective exists, every wrong option or position has a mistake and every date is a real day. A lesson is `official` only when, for its current version, a teacher who didn't write it approved it, with a name and a date, it has an objective and no mistake is `unconfirmed`. Reviews of accessibility and trials with students are recorded when there are any, and a lesson doesn't wait for them. A test refuses the status without that, and publishing treats such a lesson as a draft. Every lesson is a draft written by AI, with no reviews yet.

Students get none of the record, because the mistakes tell which option is right. They get `status`.

**Publishing.** `prisma/scripts/publish-lessons.ts` puts the courses and the lessons where the API reads them. The production API runs it on every start, after the migrations and before it listens, so `git pull` and `up -d --build` also publish what changed. It creates no users and no store items.

- It makes sure every language and level has its course.
- `PUBLISH_LESSONS=official`, the default, writes only official lessons to MongoDB. `PUBLISH_LESSONS=drafts` writes every lesson that isn't withdrawn, for the closed test. Any other value keeps the API from starting, and the log says why.
- A lesson is found by its record's `id`, or by its kind and question when it was written before records existed. When its content changed, the document is written again with the same `_id`, so the answers students gave stay with it.
- A lesson that is no longer published (withdrawn, taken out of the file, or not official where only official ones go) stays in MongoDB with `published: false`, and its `Activity` row follows. It leaves the path, the counts of `GET /courses` and the rule that opens the next lesson, and the API answers 404 to who asks for it or answers it by its id. A document that was put in MongoDB in another way has no review, so with `official` it isn't published either. `drafts` doesn't bring that one back: nothing here says that it was ever a lesson of the path. Nothing a student did is deleted: answers, diamonds, XP and study days stay, and the lesson comes back with them when it is published again.
- Running it again changes nothing. Two API instances that start together wait for each other. If it fails (MongoDB away, say), the log says `Lessons not published` and the API starts with the lessons it had.

To publish a lesson, the owner:

1. writes the teacher's review in the lesson's `record`, with the source or the teacher's name for every mistake;
2. sets `status: 'official'` and runs `yarn test`, which says what is still missing;
3. merges, and on the server runs the two lines of Update below. The log of the API then says how many lessons are in the path.

To correct an official lesson, change it, add one to `version` and set `status` back to `draft`: the approvals were for the earlier version, so in production it leaves the path until the new one is approved. To take a lesson out, set `status: 'withdrawn'`.

**Learning from answers.** Each answer is saved with which option it was, never with its text, so a teacher can see which wrong options students really choose ([issue #81](https://github.com/NortonLiaz88/code-x-node-api/issues/81)). The app sends and gets what it always did.

| Column of `UserActivity` | What it holds |
| --- | --- |
| `choice` | The option's letter in multiple choice and code completion. In code ordering, the position of the first line out of place, or `right` for a right order. `other` for a response that is none of the lesson's options. These are the keys of the record's `mistakes`; a check in the database refuses anything else |
| `attempt` | Which try at the lesson it was, from 1, counting the answers to every version of it, and those saved before this existed. It is counted under the per-student lock, so two answers sent at the same moment are tries 1 and 2 |
| `recordId`, `recordVersion` | The lesson's record id and version when the student answered. Empty for a document without a record: such answers are graded and saved as always, and stay out of the totals |

A shown answer keeps `recordId` and `recordVersion` only. Reading an explanation keeps none of the four.

`GET /admin/lesson-answers` (admins only) answers `{minimumStudents, lessons}`, with one entry per lesson and version:

```json
{
  "recordId": "py-V2-1", "version": 2, "current": true,
  "course": "python", "type": "multiple_choice", "question": "O que este programa mostra depois que x muda?",
  "tooFew": false,
  "students": 12, "firstTries": 12, "rightFirstTry": 7, "answerShown": 1,
  "wrongOptions": [
    { "option": "b", "firstTry": 4, "anyTry": 5 },
    { "option": "c", "firstTry": 1, "anyTry": 2 },
    { "option": "d", "firstTry": 0, "anyTry": 0 }
  ]
}
```

- Every number counts students, each once: `students` answered this version, `firstTries` of them had never tried the lesson before, at any version, `rightFirstTry` got it right then, `answerShown` asked to see the answer. For each wrong option, `firstTry` chose it first and `anyTry` chose it in any try. An answer that arrived twice (a retry after a lost connection) is a second row, as it always was, and changes no total except that later tries have a higher number.
- A wrong option nobody chose comes with zeros: the options of the version in MongoDB are the keys of its `explanations`, one for each wrong option or position. An earlier version (`current: false`) lists only the options somebody chose, and so does a lesson that is no longer in MongoDB, which comes last with `course`, `type` and `question` null. A lesson taken out of the path is `current: false` too.
- **Totals only, never a student.** A version that fewer than `MINIMUM_STUDENTS_FOR_TOTALS` students answered (5, in `src/lesson-answers/minimum-students.ts`) comes as `tooFew: true` with no number at all, not even how many answered. So that nothing can be found by subtracting, there is no sum over versions or lessons, no filter by date, course or group, and no date in the answer. Students are counted in whole groups of 5, in the order they first answered the version: the sixth to the ninth appear when the tenth answers, so reading the totals twice never shows what one new student did. What remains: a later try of a student who is already counted changes the totals when it is saved.
- The lessons come in the order of the path, each followed by its earlier versions.

A lesson that doesn't exist, or a student with no active course, gets a 404.

### Progress

Every account has a `Progress` row from sign-up, so `GET /profile/me` always returns `progress` with numbers, never `null`:

| Field | What it counts |
| --- | --- |
| `studyDaysThisMonth`, `studyDaysTotal` | Study days: days on which the student answered a lesson (right or wrong), read an explanation or asked the tutor a question. A day is counted once, by the date in `America/Sao_Paulo`. The month count simply starts again with each month; nothing is ever taken away. |
| `accumulatedDiamonds` | The diamond balance. It is the only one: `diamonds` at the top of the response repeats it, and the `User.diamonds` column is no longer read. |
| `accumulatedExpirience` | XP earned from lessons. |
| `exercises`, `done` | Answers sent, and right answers, counted from the saved answers. An answer that was shown to the student is neither, nor is an explanation that was read. |
| `chat` | Conversations with the tutor that have at least one message. |
| `consecutiveDays` | Kept for app versions that show "dias consecutivos": study days in a row up to today (a day with nothing studied yet doesn't break it). New screens should show the study days instead, which never drop. |
| `accumulatedTime` | Always `null`. The API only sees the moment an answer arrives, so it can't tell how long someone studied, and it no longer makes a number up. |

The `progress` of `POST /user-activities` holds what that answer earned (`accumulatedDiamonds` and `accumulatedExpirience`, both 0 when it earned nothing), `accumulatedTime: null`, and the three study day numbers after the answer. `GET /progress/calendar/:month?year=2027` lists the study days of a month as `YYYY-MM-DD`, also in `America/Sao_Paulo`. Without `year` it is this year; a month or a year that doesn't exist answers 400.

### Privacy (LGPD)

`GET /privacy-policy` returns the current policy as `{version, sections}`; the text lives in `src/privacy/privacy-policy.ts`, and changing it means a new `PRIVACY_POLICY_VERSION`. Sign-up must send that version as `privacyPolicyVersion`, and the API stores it with the date (`User.privacyPolicyVersion`, `privacyConsentAt`); any other value is refused with a field error. A signed-in student can download everything stored about them with `GET /me/export` (account, profile answers, progress, every answer with the option that was chosen, study days, purchases, the requests to change the email of the last day, without their codes, and every tutor conversation from MongoDB) and delete the account with `DELETE /me`, which removes the user, every table linked to it and their tutor sessions.

**What the owner decides** is in `POLICY_FACTS`, in `src/privacy/privacy-policy.ts`: who answers for the data, the contact email, and the company that runs the language model. That one is `null` while the model runs on the project's own server. Before a server uses a company's model (`LLM_PROVIDER` in code-x-ai), put the company's name there, with a new version.

The policy says what is kept of each answer, and that the count of answers shows nobody and needs at least 5 students (the number comes from `MINIMUM_STUDENTS_FOR_TOTALS`). Which option an answer was is in the answer's own row, so the export carries it and `DELETE /me` removes it.

**Pages for Google Play:** `GET /privacy` shows the policy, and `GET /delete-account` deletes an account without the app: it asks for the email and the password, signs in and calls `DELETE /me`. Play asks for both addresses, in the listing and in the data safety form.

Every public page sends its own `Content-Security-Policy` (`pagePolicy` in `src/web/page.ts`): it runs its own script only, talks to this API only and never opens inside another site. Deleting an account also removes its email from the beta waitlist.

**Retention:** chat logs and all other personal data are kept while the account exists and deleted with it. The databases keep nothing after `DELETE /me`, with one exception: when a code to change the email or a password link was asked for in the last 24 hours, `EmailCodeSent` keeps, until those 24 hours pass, a keyed hash of the address it went to, with no account and no way back to the address, so that deleting an account and making it again can't be used to fill someone's mailbox. The backups that were already made keep it until they are removed, 14 days at most (`BACKUP_KEEP_DAYS`), and the deletion page says so. A unit test checks that deletion covers every table linked to a user, so a new table must be added to `PrivacyService.deleteAccount` (or cascade from the user).

### The site

The API also serves the project's site, in Portuguese, with no login (`src/site`):

| Address | What it is |
| --- | --- |
| `/` | The home page |
| `/guide`, `/guide/:page` | The guide: using the app, the account, and the code (`guide.ts`) |
| `/guide/api` | The public routes, with an example, the limit and the errors of each, and a button that calls the ones that only read (`public-routes.ts`) |
| `/status` | `GET /health` in words |

The forms are the pages that were already here: `/waitlist`, `/privacy`, `/delete-account` and `/reset-password`. The pages are on the same address as the routes they call, so they need no `CORS_ORIGINS`, and when the machine is off the site is off too.

Limits, rewards and versions in the text come from the code. A test compares `public-routes.ts` with the controllers: a route that becomes public, stops being, or changes its limit fails it until the page says so. The rest of the guide is text, so a change to what the app does has to be written there too.

### Beta waitlist

`GET /waitlist` (no login) is a public page with the form; send people there. It posts to `POST /waitlist {email, name?, source?, consentVersion}`, which takes 5 requests a minute per IP and answers the same `202` whether or not the email is already on the list, so nobody can check who signed up. The consent text has its own version (`GET /waitlist/consent`, text in `src/waitlist/waitlist-consent.ts`), and each entry keeps the version and the date it was accepted. A hidden field catches simple bots: they get the same answer and nothing is saved.

Admins list the waitlist with `GET /admin/waitlist`, download it with `GET /admin/waitlist/export` (CSV, with spreadsheet formulas neutralised) and remove someone who asks with `DELETE /admin/waitlist/:id`. Waitlist entries aren't linked to accounts: inviting someone means sending them the app, and they sign up as usual.

### Problem reports

`POST /problem-reports` is how a signed-in student tells whoever runs CodeX that something is wrong with the app or a lesson ("Relatar um problema" in the app). A tutor's answer has its own report, `POST /chat/sessions/:referenceId/reports`.

The body is `{kind, text?, screen, lessonId?, lessonVersion?, appVersion?, androidVersion?, deviceModel?}`, and nothing else gets through:

- `kind`: `app_broken`, `lesson_error`, `unclear` or `other`. `text` is the student's own words, up to 1000 characters; it is optional, except for `other`.
- `screen`: where the report was opened: `account`, `lesson`, `lesson_not_loaded`, `path_not_loaded` or `courses_not_loaded`.
- `lessonId`: the lesson's id in the lesson store (the path's `referenceId`). The API reads the lesson's record id and version from the lesson itself; `lessonVersion` is the version the student saw (`GET /activities/:course/:id` now sends `recordId` and `recordVersion`, and nothing else of the record). A lesson that doesn't exist, or can't be read, is left out and the report is saved without it.
- `appVersion`, `androidVersion`, `deviceModel`: one short line each.

It answers `201 {id}`, the report's number. Each student can send 3 a minute and 10 a day (the date in `America/Sao_Paulo`, counted from the table); past that the answer is `429` with a `message` to show, and `error: 'PROBLEM_REPORT_DAILY_LIMIT'` for the day's limit.

Reports are rows of `ProblemReport`, tied to the account: they are part of `GET /me/export` and are deleted with the account. There is no admin screen, so each report is also emailed to `SUPPORT_EMAIL` (default `codextutor.app@gmail.com`, from `src/mail/support.ts`, the one place for that address). The email is plain text with the report's number, the kind, the text, the lesson and the versions, and never the student's id, name, email or phone; its subject is the number and the kind only. It is sent after the report is saved and isn't waited for: if it fails, the log says which number, and the report is still in the table. At most 30 of these emails go in a day, from all the students together, so nobody can use up the mail server's daily limit, which codes and password links share; the last one says so, and later reports are only in the list. Deleting the account deletes the rows, not the emails already sent: they name nobody, but the student's own text is in them, so `deploy/clean-mailbox.py` deletes them within 90 days (see Deploy).

Admins read them with `GET /admin/problem-reports?page=1` (20 a page: the open ones first, then the newest first; `userId` is the account, to answer the student) and mark one as done, or open it again, with `PATCH /admin/problem-reports/:id {resolved: true|false}`.

### Field errors

A request with invalid fields gets a 400 whose `fields` list names each one, as `{field, message}` with a message in Portuguese where there is one. `message` keeps Nest's usual list. `PATCH /profile/me {username?, phoneNumber?}` changes the account; a value someone else already has gets a 409 with the same `fields` list. The email is changed with a code (see Email change).

### Health, rate limits and logs

`GET /health` (no login) checks PostgreSQL, both MongoDB connections and the tutor. It answers `200` with `status: ok`, or `status: degraded` when only the tutor is down, and `503` with `status: down` when a database is down, so an uptime monitor can watch it.

Each client IP gets 300 requests a minute. Login and password reset get 10, sign-up gets 60, questions to the tutor get 20, the waitlist form gets 5, and problem reports get 3 for each student. Asking for a code to change the email gets 5 and typing it gets 10, for each student (see Email change for the limits by hour and by day). Past the limit the API answers `429` with a message ready to show. Each request is logged in one line (method, path without the query, status, time, user id), never with bodies or headers. Successful health checks aren't logged.

A classroom shares one address, so three of these limits are not for the IP alone. Login and asking for a reset link (`POST /auth/login`, `POST /auth/forgot-password`) get 10 a minute for the IP and the email together (lower case, without the spaces around it; a request with no email counts with the others like it), and 60 a minute for the IP over all emails. An IPv6 address counts as its /64 network. An email also gets 30 refused logins in 15 minutes over all addresses (`src/infra/http/security/account-attempts.ts`); past that the login answers `429` without checking the password, the same whether or not the email has an account. A network where that account signed in before, or from where its password was reset, is left out of this count, so other people's tries don't keep a student out. The count and the known networks live in memory, as keyed hashes, and start again with the API. The tutor's routes count for each signed-in student, also when the token has run out (the request then gets the `401` that makes the app renew it), and requests with no token are counted apart from them: 20 questions a minute on the two routes that send one together, and 10 new conversations a minute.

## Deploy

Production runs at home, on the machine with the GPU (decided on 2026-12-31): the API, the databases, the tutor and its model. [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) gives it an `https://` address without opening a port. The tunnel is free; what costs money is the domain. When the machine is off, the whole app is off.

| File | What it adds |
| --- | --- |
| `docker-compose.prod.yml` | The API, Postgres, MongoDB, MinIO and the tutor. Publishes no port |
| `docker-compose.tunnel.yml` | The way in: cloudflared. It can reach the API, and no database of the stack |
| `docker-compose.local-model.yml` | The model, on the machine's own GPU |

`COMPOSE_FILE` in `.env` names them, so every command is a plain `docker compose ...`, and the backup and restore scripts use the same ones. Migrations run each time the API starts.

**With one script**

`deploy/server.sh` does the first deploy's steps that need no account (4, without the tunnel and the email, and 5) and every update. It writes a report about the machine, with no password in it, pulls both repos, makes the secrets that are missing, takes a backup when production already runs, builds, starts and checks the result. It stops at the first thing that is wrong and never deletes data. `deploy/server.sh --check` only writes the report.

```bash
mkdir -p ~/codex-production && cd ~/codex-production
git clone https://github.com/NortonLiaz88/code-x-node-api
code-x-node-api/deploy/server.sh
```

When `CLOUDFLARE_TUNNEL_TOKEN` is in `.env`, the next run turns the tunnel on. The same steps by hand:

**First deploy**

1. On the machine: Docker, the NVIDIA Container Toolkit, and no sleep or hibernation (`sudo systemctl mask sleep.target suspend.target hibernate.target`). Production is a folder of its own, apart from the one where you develop, with both repos side by side:
   `git clone https://github.com/NortonLiaz88/code-x-node-api && git clone https://github.com/NortonLiaz88/code-x-ai`
2. The domain is `coffelabs.com.br`, and its DNS is already at Cloudflare. To use another one, register it (a `.com.br` at [Registro.br](https://registro.br)), set there the two name servers that Cloudflare gives, and change the addresses below.
3. At Cloudflare, turn on two-step verification for the account: whoever gets into it can point the tunnel at other addresses of the house's network. Then, in Zero Trust > Networks > Tunnels: create a tunnel of the kind Cloudflared and copy its token. Add one public hostname: `api-codex.coffelabs.com.br`, service `http://api:8000`. Leave Bot Fight Mode and "Under Attack" off: they ask for a browser, and the app isn't one.

   The site is at `https://api-codex.coffelabs.com.br/`. For a shorter address, add a second public hostname to the same tunnel, `codex.coffelabs.com.br`, with the same service, `http://api:8000`. The app, the emails and Google Play keep using `api-codex`.

   Then, on the domain's own page, turn on what the Free plan has (checked in January 2027). Names may move in the dashboard; they are under Security.

   | What | Setting |
   | --- | --- |
   | DDoS protection | Nothing to do: [it is on in every plan](https://developers.cloudflare.com/ddos-protection/about/) |
   | [Free Managed Ruleset](https://developers.cloudflare.com/waf/managed-rules/) | Check that it is on |
   | [Rate limiting rule](https://developers.cloudflare.com/learning-paths/application-security/rate-limiting/features/), the only one of the plan | Path equals `/auth/login`; more than 20 requests in 10 seconds from one IP; action Block, for 10 seconds |
   | [Custom rule](https://developers.cloudflare.com/waf/custom-rules/) | `(http.host in {"api-codex.coffelabs.com.br" "codex.coffelabs.com.br"} and (starts_with(http.request.uri.path, "/wp-") or starts_with(http.request.uri.path, "/.env") or starts_with(http.request.uri.path, "/.git")))`; action Block |

   Use only the action Block: a challenge asks for a browser too. The rate limiting rule is for the whole domain, so check first that no other project there needs it or has the same path. It counts per IP only; the API has its own limits besides (see Health, rate limits and logs). To check, open `https://api-codex.coffelabs.com.br/.env` (Cloudflare's block page, status 403) and `/health` (200), and sign in with the app.
4. Write the secrets. They live only in the `.env` files of the machine, never in git, and only their owner reads them (`chmod 600 .env`).
   - `code-x-node-api/.env`: copy `.env.example`, then set `COMPOSE_FILE` (the line is there), `CLOUDFLARE_TUNNEL_TOKEN`, `POSTGRES_PASSWORD`, `JWT_SECRET_KEY`, `JWT_REFRESH_SECRET_KEY`, `MINIO_ACCESS_KEY` and `MINIO_SECRET_KEY` (each `openssl rand -hex 32`: the database's password goes into an address, where `@` or `/` would break it), `SMTP_URL` and `MAIL_FROM` (next section), and `RESET_PASSWORD_URL=https://api-codex.coffelabs.com.br/reset-password`. Database and service addresses come from the compose files.
   - `code-x-ai/.env`: copy `.env.example`. The model's name is `LLM_MODEL`.
5. Start it from `code-x-node-api`: `docker compose up -d --build`. The first start downloads the model, about 5 GB.
6. Check `https://api-codex.coffelabs.com.br/health` from a phone off the Wi-Fi. It should answer `{"status":"ok"}`. Build the app's release with `API_URL=https://api-codex.coffelabs.com.br`, sign up and ask the tutor a question. Then ask for a password link, and open it from the email on the phone.
7. Make yourself an admin after signing up: `docker compose exec api yarn admin:grant you@example.com`.

The address is written into the app when it is built, so changing the domain later needs a new version in the store.

**Update:** `deploy/server.sh`, or by hand:

```bash
cd code-x-ai && git pull && cd ../code-x-node-api && git pull
docker compose up -d --build
```

The API is away for some seconds while it restarts. It first finishes the answers it is giving, for 30 seconds at most (a new version of the tutor itself can still cut one).

Each start publishes the courses and the lessons (see Publishing). Set `PUBLISH_LESSONS=drafts` in `.env` only on the server of the closed test.

Logs: `docker compose logs -f api tutor`. Each container keeps at most 50 MB of logs.

### Email with Gmail

Any SMTP server works. The project's own Gmail account is free, and sends about 500 emails a day.

1. In the Google account, turn on 2-Step Verification, then create an app password at [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords).
2. In `.env`, with the password's spaces taken out: `SMTP_URL=smtps://codextutor.app%40gmail.com:<app password>@smtp.gmail.com:465` and `MAIL_FROM=CodeXLogi <codextutor.app@gmail.com>`.

Gmail keeps what it sends, so the clean-up below is part of this choice.

### Emails are deleted within 90 days

The privacy policy promises it. `deploy/clean-mailbox.py` signs in to the same mailbox over IMAP and deletes for good what is older than 80 days (`MAILBOX_KEEP_DAYS`): the emails about problem reports, the links and codes sent to students, the answers to any of them, and every notice that an email wasn't delivered. It knows them by the subject, so answer a student by replying, not with a new email. Other emails stay. The ten days of margin are for a machine that was off.

1. In Gmail's settings, under Labels, "All Mail" and "Trash" have "Show in IMAP" on.
2. See what it would delete: `deploy/clean-mailbox.py --dry-run`.
3. Create a check at [healthchecks.io](https://healthchecks.io) with a 1 day period and a 12 hour grace time, and put its URL in `MAILBOX_PING_URL`. Without it nobody hears that the clean-up stopped, for example because the app password was revoked.

`sudo deploy/install-timers.sh` runs it every day, together with the backup.

### The model on your own GPU

The privacy policy tells students that no AI company gets what they write to the tutor. Ollama asks for no password, so **never open its port (11434) to the internet**; the compose file publishes none.

A model of 7 billion parameters fits in 8 GB of GPU memory, and two don't: stop the development stack's Ollama while production runs. It writes one answer at a time and the others wait in line: on a GTX 1070 Ti an answer takes about 3 seconds, and with five questions at once the last student waited 13 to 19 seconds for the first word. So watch `GET /admin/tutor-metrics` during the closed test.

A company's model (`groq`, `anthropic` or `gemini` in `LLM_PROVIDER`) needs the company's name in the privacy policy first: `modelCompany` in `src/privacy/privacy-policy.ts`.

### On a server with a public address

`docker-compose.caddy.yml` takes the place of `docker-compose.tunnel.yml` in `COMPOSE_FILE`: Caddy gets the HTTPS certificate by itself, with `API_DOMAIN` and `ACME_EMAIL` in `.env`, an `A` record for the domain, and ports 80 and 443 open. Without a GPU there, leave out `docker-compose.local-model.yml` and point `OLLAMA_URL`, in `code-x-ai/.env`, to the machine that has one through a private network (WireGuard or Tailscale). The policy says where the data is and who carries it, so it changes first.

## Backups and uptime alerts

`deploy/backup.sh` saves Postgres (`pg_dump`), every MongoDB database (`mongodump`, so lessons and tutor conversations) and the MinIO volume into one folder per run under `BACKUP_DIR`, with a `SHA256SUMS` file. Only the owner can read them. It keeps `BACKUP_KEEP_DAYS` (12) days, makes an encrypted second copy when `BACKUP_RSYNC_TARGET` is set (it keeps the same days), and pings `BACKUP_PING_URL` only when everything worked. The privacy policy says that a deleted account leaves the backups within 14 days, so it takes no value above 13. The newest backup always stays: when the backup has been failing for two weeks, fix it, or delete that one by hand. Settings are the `BACKUP_*` lines in `.env` (see `.env.example`).

**Set it up once on the server**

1. The key of the second copy, with [age](https://github.com/FiloSottile/age): `sudo apt install age` on the server, then `age-keygen`, on your own computer if you have another. It prints two keys; close that terminal once they are kept. The **secret** one (`AGE-SECRET-KEY-1...`) goes in your password manager and on paper, and never stays on the server or in git: without it nobody opens the copy, you included. The public one (`age1...`) goes in `BACKUP_AGE_RECIPIENT`. It only locks, so the server can't open its own copies, and neither can who takes the disk. Without it no second copy is made. The backups in `BACKUP_DIR` are not encrypted; only root reads them.
2. The second copy: a folder on another disk, in `BACKUP_RSYNC_TARGET`. It may sit beside other files: the script only adds and removes the ones named like its own backups. Create its parent folder on that disk by hand (`/media/second-disk/backups` for `/media/second-disk/backups/codex`): when the disk isn't there the copy then fails, and you hear of it. A disk in the same house doesn't survive a theft or a fire. A copy kept somewhere else has to lose its old days too, and a company's server needs its name in the privacy policy first.
3. Missed-backup alert: create a free check on [healthchecks.io](https://healthchecks.io) with a 1 day period and a 12 hour grace time, alerting the maintainer by email, and put its ping URL in `BACKUP_PING_URL`. A failed or missing backup means no ping, so the check alerts.
4. Run it once by hand, `sudo deploy/backup.sh`, and check that a folder appears in `BACKUP_DIR` and a `.tar.age` file on the other disk. Open that file once with the secret key (below), to know that the key you kept is the right one.
5. Every night at 03:15, with the clean-up of the mailbox an hour later: `sudo deploy/install-timers.sh`. They are systemd timers, so a night with the machine off is made up for when it is on again. `systemctl list-timers 'codex-*'` says when each one runs, and `journalctl -u codex-backup` what happened.

**Uptime alert:** create a free HTTP monitor on [UptimeRobot](https://uptimerobot.com) (or a healthchecks.io HTTP check) for `https://api-codex.coffelabs.com.br/health`, every 5 minutes, alerting the maintainer by email. `/health` answers 503 when a database is down and fails outright when the API, the machine or its internet is, so all of them alert.

**Rehearse a restore**, without touching production:

```bash
sudo deploy/rehearse-restore.sh /var/backups/codex/2026-12-08T0315Z
```

It restores the backup into databases made only for this, prints how many accounts, conversations and lessons came back beside what production has, and takes them away. Do it once after the first backup, and now and then.

**Restore for real** (replaces everything in production):

```bash
sudo deploy/restore.sh /var/backups/codex/2026-12-08T0315Z
```

It checks the checksums, asks you to type the project name, stops the API and the tutor, restores Postgres (`pg_restore --clean`), MongoDB (`mongorestore --drop`) and MinIO, and starts them again.

**From the second copy**, open the file first. Paste the secret key when it asks; it doesn't show.

```bash
mkdir -p -m 700 ~/opened && read -rsp 'Secret key: ' key &&
  printf '%s\n' "$key" | sudo age -d -i - /media/second-disk/backups/codex/2026-12-08T0315Z.tar.age |
  tar -xf - -C ~/opened; unset key
```

Use the folder that comes out, `~/opened/2026-12-08T0315Z`, in either command above, and delete `~/opened` at the end: it isn't encrypted. On a new server, do this before the first backup: the second copy keeps only the days that the server has.

**Tried on the local stack (2026-12-08):** backup, then `DELETE /me` for the seeded student (account and 34 tutor conversations gone), then restore: the student could log in and `GET /me/export` matched the export taken before the backup, every conversation and message included, and a file put in MinIO before the backup was back. Use `COMPOSE_FILE=docker-compose.yml` to run the scripts against the local stack.

**Tried on every change:** the CI job `backup` runs `test/smoke/backup.sh`. With the databases of `docker-compose.prod.yml` it takes a backup, deletes the data, checks that a damaged backup is refused, restores, and compares. It doesn't cover the server itself: the timers, the second disk and the alerts still need the steps above. The CI job `mailbox` runs the clean-up on a real mail server, `test/smoke/clean-mailbox.py`.

## Environment variables

Copy `.env.example` to `.env`. Inside compose, the database, Mongo, MinIO and tutor addresses are overridden with the service names, so only the secrets need filling in.

| Variable | Used for |
| --- | --- |
| `PORT` | Port the API listens on (default 8000) |
| `JWT_SECRET_KEY` | Signs access tokens. Generate with `openssl rand -hex 32` |
| `JWT_REFRESH_SECRET_KEY` | Signs refresh tokens. Must differ from `JWT_SECRET_KEY`; the API refuses to start otherwise |
| `DATABASE_URL` | PostgreSQL connection string |
| `MONGO_URL` | MongoDB connection string |
| `TUTOR_SESSIONS_DB` | Database holding tutor chat sessions; must match code-x-ai (default `codex`) |
| `TUTOR_TIMEOUT_MS` | How long to wait for the tutor before giving up, in ms (default `120000`); for streamed answers, the longest silence between events |
| `TUTOR_DAILY_QUESTIONS` | Optional: questions each student can ask the tutor in a day (default `50`, `0` for no limit) |
| `TUTOR_TOTAL_DAILY_QUESTIONS` | Optional: questions all students together can ask the tutor in a day (default `1000`, `0` for no limit) |
| `MINIO_ENDPOINT`, `MINIO_PORT`, `MINIO_USE_SSL` | MinIO address |
| `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY` | MinIO credentials (compose also uses them as the MinIO root user) |
| `MINIO_BUCKET` | Bucket name (compose creates it) |
| `TUTOR_URL` | Base URL of the tutor service, without a trailing slash |
| `SEED_PASSWORD` | Optional password for the seeded demo users |
| `PUBLISH_LESSONS` | Production: `official` (default) publishes only official lessons, `drafts` every lesson that isn't withdrawn. Any other value keeps the API from starting |
| `SMTP_URL` | Optional SMTP server for emails, such as `smtp://user:pass@host:587`; without it, emails go to the log, and in production none is sent |
| `MAIL_FROM` | Optional sender address (default `CodeXLogi <no-reply@codex.local>`) |
| `SUPPORT_EMAIL` | Optional: the address of whoever runs CodeX, where problem reports are emailed, and where students are told to write (default `codextutor.app@gmail.com`) |
| `RESET_PASSWORD_URL` | Where the link of the reset email goes. Production needs `https://api-codex.coffelabs.com.br/reset-password`; the default, `codex://reset-password`, opens the app directly, but Gmail doesn't make it a link |
| `PUBLIC_API_URL` | This API's public address, such as `https://api-codex.coffelabs.com.br`. Google, GitHub and Facebook send the browser back to it; without it, all three are off |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and the same for `GITHUB_` and `FACEBOOK_` | Optional: the keys that turn each one on (see Google, GitHub and Facebook) |
| `RESET_TOKEN_TTL_MINUTES` | Optional minutes a reset link works (default 30) |
| `LLM_PROVIDER`, `LLM_MODEL` | Compose only: the tutor's model provider and model (default `ollama`, `qwen2.5:7b`) |
| `TUTOR_PATH` | Optional, compose only: path to the code-x-ai checkout (default `../code-x-ai`) |
| `TRUST_PROXY` | Optional: number of reverse proxies in front of the API (the production stack sets `1`), so rate limits see the client's IP. Leave unset when nothing is in front |
| `CORS_ORIGINS` | Optional comma-separated browser origins allowed to call the API; the app doesn't need it |
| `PRISMA_LOG_QUERIES` | Optional: `true` logs every SQL query (noisy, for debugging) |

## Develop without Docker for the API

Run only the dependencies in Docker and the API on your machine (Node 22):

```bash
docker compose up -d postgres mongo minio tutor
yarn install
npx prisma migrate deploy
yarn seed
yarn start:dev
```

## Tests and checks

```bash
yarn lint:check   # eslint + prettier, no fixes
yarn build
yarn test         # unit tests
yarn test:e2e     # social sign-in, on the PostgreSQL of DATABASE_URL
```

CI runs the same steps on every pull request (`.github/workflows/ci.yml`).

`node test/smoke/shutdown.mjs` asks the API to stop in the middle of an answer and checks that the student gets all of it. It needs `yarn build` and the two databases. CI runs it too.

`bash test/smoke/email-change.sh` checks the email change on a real PostgreSQL with the migrations applied (it reads `PGHOST`, `PGPORT`, `PGUSER` and `PGDATABASE`, as `psql` does) and deletes what it creates. CI runs it too.

`tools/defense-check` attacks a local copy of the API and says which defenses held (its README says how to run it).

## Database changes

Edit `prisma/schema.prisma`, then `npx prisma migrate dev --name <change>` with the stack running, and commit the generated folder under `prisma/migrations`.
