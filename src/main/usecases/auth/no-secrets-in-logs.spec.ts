import { AccountAttempts } from 'src/infra/http/security/account-attempts';
import { AuthController } from 'src/presentation/controllers/auth/auth.controller';
import { DbAuthentication } from 'src/data/usecases/authentication/db-authentication';
import { DbAddUser } from 'src/data/usecases/user/add-user/db-add-user';

// Once every login wrote the typed password and the stored hash to the log.
// Whatever these paths log, it must hold neither, nor the student's e-mail.
const TYPED = 'typed-password-1';
const HASH = '$2b$10$stored-hash';
const EMAIL = 'ada@example.com';
const account = { id: 1, email: EMAIL, username: 'ada', password: HASH };

let written = '';

beforeEach(() => {
  written = '';
  const keep = (...args: unknown[]) => {
    written += args.map((arg) => JSON.stringify(arg) ?? '').join(' ');
    return true;
  };
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    jest.spyOn(console, method).mockImplementation(keep);
  }
  // Nest's Logger writes here.
  jest.spyOn(process.stdout, 'write').mockImplementation(keep);
  jest.spyOn(process.stderr, 'write').mockImplementation(keep);
});

afterEach(() => jest.restoreAllMocks());

const expectNoSecrets = () => {
  const log = written;
  jest.restoreAllMocks();
  for (const secret of [TYPED, HASH, EMAIL]) {
    expect(log).not.toContain(secret);
  }
};

const login = (valid: boolean) => {
  const authentication = new DbAuthentication(
    { getByEmail: async () => account as any },
    { compare: async () => valid },
    { generate: async () => ({ token: 't', refreshToken: 'r' }) as any },
  );
  const controller = new AuthController(
    {
      loginWithCredentials: (body: any) => authentication.auth(body),
    } as any,
    new AccountAttempts(),
  );
  return controller.login({ email: EMAIL, password: TYPED });
};

it('logs no secret when a student signs in', async () => {
  await login(true);
  expectNoSecrets();
});

it('logs no secret when the password is wrong', async () => {
  await login(false).catch(() => undefined);
  expectNoSecrets();
});

it('logs no secret when someone signs up with an e-mail that is taken', async () => {
  const signUp = new DbAddUser(
    { hash: async () => HASH } as any,
    { add: async () => account } as any,
    { getByEmail: async () => account } as any,
    { getByUsername: async () => account } as any,
  );
  await signUp
    .add({ email: EMAIL, username: 'ada', password: TYPED } as any)
    .catch(() => undefined);
  expectNoSecrets();
});
