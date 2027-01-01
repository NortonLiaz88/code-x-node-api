# Defense check

It attacks a copy of the API running on your own machine, the way a stranger or a curious student would, and says which defenses held. Run it before a release, or after changing login, roles, the chat or the limits.

It signs up two students, tries what each one must not be able to do, and deletes them at the end:

- routes without a login, and the admin's routes as a student;
- changed tokens, and a role asked for at sign-up;
- another student's chat;
- texts that are too long, and a login made of a query;
- guessing passwords, and what a refused login gives away;
- many questions at once to the tutor;
- the headers of the answers.

## Run

Install [Blood](https://github.com/anomalyco/blood) 0.0.30 (Linux or macOS, with Clang 16 or newer), start the API (README, "Run the whole stack locally"), then:

```bash
cd tools/defense-check
blood run                                # http://127.0.0.1:8000
blood run -- http://localhost:8010       # another port
```

Each line says `ok`, `FAIL` or `skip`, and the exit code is 0 only when nothing failed. The tutor check asks at most 3 questions, and is skipped when the tutor is down. Wait a minute between two runs, so the login limit starts again.

It refuses any address that is not this machine. Keep it that way: it makes accounts and many requests.

Blood is an early version and its authors don't recommend its cryptography for production, so it is used only for this tool. Nothing here goes into the API or its image.

`blood test` runs the tool's own tests.
