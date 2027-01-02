import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { FieldValidationPipe } from 'src/main/dto/error/field-errors';
import { MAILER } from 'src/password-reset/mailer';
import { PasswordResetModule } from 'src/password-reset/password-reset.module';
import { PRIVACY_POLICY_VERSION } from 'src/privacy/privacy-policy';
import { ProfileService } from 'src/profile/profile.service';
import { ProviderAccount, SocialProviders } from 'src/social-login/providers';
import { SocialLoginModule } from 'src/social-login/social-login.module';
import { SocialLoginService } from 'src/social-login/social-login.service';

// Google, GitHub and Facebook are played by this test; the routes, the
// PostgreSQL and its constraints are real. It needs DATABASE_URL with every
// migration applied, and deletes the accounts it makes.
const TAG = `social${Date.now()}`;
const PASSWORD = 'segredo1';

describe('signing in with Google, GitHub or Facebook', () => {
  let app: INestApplication;
  let prisma: PrismaClientService;
  let comesBack: ProviderAccount;
  const mails: { to: string; subject: string; text: string }[] = [];
  const before = { ...process.env };

  beforeAll(async () => {
    Object.assign(process.env, {
      JWT_SECRET_KEY: 'only-for-this-test',
      JWT_REFRESH_SECRET_KEY: 'also-only-for-this-test',
      PUBLIC_API_URL: 'https://api.example.com',
      GOOGLE_CLIENT_ID: 'id',
      GOOGLE_CLIENT_SECRET: 'secret',
      GITHUB_CLIENT_ID: 'id',
      GITHUB_CLIENT_SECRET: 'secret',
    });
    const moduleRef = await Test.createTestingModule({
      imports: [
        ThrottlerModule.forRoot([{ limit: 1000, ttl: 1000 }]),
        SocialLoginModule,
        PasswordResetModule,
      ],
    })
      .overrideProvider(SocialProviders)
      .useValue({
        authorizeUrl: (_provider: string, state: string) =>
          `https://provider.example/?state=${state}`,
        account: async () => comesBack,
      })
      .overrideProvider(MAILER)
      .useValue({ send: async (mail: any) => void mails.push(mail) })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new FieldValidationPipe());
    await app.init();
    prisma = app.get(PrismaClientService, { strict: false });
  });

  afterAll(async () => {
    const userId = {
      in: (
        await prisma.user.findMany({
          where: { username: { startsWith: TAG } },
          select: { id: true },
        })
      ).map(({ id }) => id),
    };
    await prisma.progress.deleteMany({ where: { profile: { userId } } });
    await prisma.userCourse.deleteMany({ where: { userId } });
    await prisma.userPreference.deleteMany({ where: { userId } });
    await prisma.profile.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
    await app.close();
    process.env = before;
  });

  const post = (path: string, body: object = {}) =>
    request(app.getHttpServer()).post(path).send(body);

  const start = async (provider = 'google') => {
    const { body } = await post(`/auth/social/${provider}/start`).expect(200);
    const state = new URL(body.url).searchParams.get('state');
    return { secret: body.secret as string, state };
  };

  const callback = async (provider: string, query: object) => {
    const { text } = await request(app.getHttpServer())
      .get(`/auth/social/${provider}/callback`)
      .query(query)
      .expect(200);
    return /codex:\/\/social-login\?(\w+)=([\w-]+)/.exec(text).slice(1);
  };

  /** To the provider and back to the app. */
  const trip = async (account: ProviderAccount, provider = 'google') => {
    comesBack = account;
    const { secret, state } = await start(provider);
    const [, code] = await callback(provider, { state, code: 'x' });
    const { body } = await post('/auth/social/finish', { secret, code });
    return { secret, code, body };
  };

  const email = (name: string) => `${name}@${TAG}.example`;
  const form = (name: string) => ({
    username: `${TAG}.${name}`,
    email: email(name),
    privacyPolicyVersion: PRIVACY_POLICY_VERSION,
    profile: {
      programmingLanguage: 'Python',
      knowledge: 'NOVICE',
      interests: ['LOOPS'],
    },
  });
  const signUpWithPassword = (name: string) =>
    post('/auth/register', { ...form(name), password: PASSWORD }).expect(200);
  /** GET /profile/me without the progress, which needs the lessons. */
  const profileOf = (token: string) =>
    new ProfileService(prisma, {
      summary: async () => null,
    } as any).getProfile(new JwtService().decode(token).payload.id);

  it('offers only the providers that have keys', async () => {
    const { body } = await request(app.getHttpServer()).get('/auth/social');

    expect(body).toEqual({ providers: ['google', 'github'] });
    await post('/auth/social/facebook/start').expect(404);
    await post('/auth/social/other/start').expect(404);
  });

  it('signs up once, and only signs in from then on', async () => {
    const google = { id: `${TAG}-ana`, email: email('ana') };
    const first = await trip(google);
    expect(first.body).toEqual({
      status: 'new_account',
      provider: 'google',
      email: google.email,
    });

    const { secret } = first;
    const created = await post('/auth/social/register', {
      secret,
      ...form('ana'),
    }).expect(200);
    const profile = await profileOf(created.body.token);
    expect(profile).toMatchObject({
      email: google.email,
      hasPassword: false,
      socialLogins: ['google'],
    });
    expect(profile).not.toHaveProperty('password');

    // Another email at Google is still the same person.
    const again = await trip({ ...google, email: 'changed@example.com' });
    expect(again.body.status).toBe('signed_in');
    expect((await profileOf(again.body.token)).id).toBe(profile.id);

    // No password opens an account that has none.
    for (const password of ['!', PASSWORD]) {
      await post('/auth/login', { email: google.email, password }).expect(
        (response) => expect(response.status).toBeGreaterThanOrEqual(400),
      );
    }
    // The secret is used up.
    await post('/auth/social/register', { secret, ...form('ana2') }).expect(
      410,
    );
  });

  it('lets a sign-up with a taken name be fixed and sent again', async () => {
    await signUpWithPassword('bia');
    const { secret } = await trip({ id: `${TAG}-caio`, email: null });

    const taken = await post('/auth/social/register', {
      secret,
      ...form('caio'),
      username: form('bia').username,
    }).expect(409);
    expect(taken.body.fields[0].field).toBe('username');

    await post('/auth/social/register', { secret, ...form('caio') }).expect(
      200,
    );
  });

  it('makes one account of two sign-ups sent together', async () => {
    const { secret } = await trip({ id: `${TAG}-duo`, email: null });

    const answers = await Promise.all(
      ['duo1', 'duo2'].map((name) =>
        post('/auth/social/register', { secret, ...form(name) }),
      ),
    );

    expect(answers.map(({ status }) => status).sort()).toEqual([200, 410]);
  });

  it('asks for the password before it opens an account with the same email', async () => {
    await signUpWithPassword('davi');
    const google = {
      id: `${TAG}-davi`,
      email: email('davi').toUpperCase(),
    };
    const { secret, body } = await trip(google);
    expect(body).toEqual({
      status: 'account_exists',
      provider: 'google',
      email: email('davi'),
      entersWith: ['password'],
    });

    await post('/auth/social/link', { secret, password: 'errada1' }).expect(
      404,
    );
    expect((await trip(google)).body.status).toBe('account_exists');

    const linked = await post('/auth/social/link', {
      secret,
      password: PASSWORD,
    }).expect(200);
    expect(await profileOf(linked.body.token)).toMatchObject({
      hasPassword: true,
      socialLogins: ['google'],
    });
    expect(mails.at(-1)).toMatchObject({
      to: email('davi'),
      subject: 'Sua conta no CodeXLogi agora abre com o Google',
    });
    expect((await trip(google)).body.status).toBe('signed_in');
  });

  it('says how an account without a password is opened', async () => {
    const google = { id: `${TAG}-eva`, email: email('eva') };
    const { secret } = await trip(google);
    await post('/auth/social/register', { secret, ...form('eva') }).expect(200);

    const github = await trip({ ...google, id: '42' }, 'github');
    expect(github.body).toMatchObject({
      status: 'account_exists',
      entersWith: ['google'],
    });
    await post('/auth/social/link', {
      secret: github.secret,
      password: '!',
    }).expect(403);
  });

  // Someone signs up with their own Google and another person's email. When
  // that person resets the password, the stranger is out.
  it('unlinks everything when the password is reset by email', async () => {
    const stranger = { id: `${TAG}-stranger`, email: null };
    const { secret } = await trip(stranger);
    await post('/auth/social/register', { secret, ...form('fabi') }).expect(
      200,
    );

    await post('/auth/forgot-password', { email: email('fabi') }).expect(202);
    await new Promise((resolve) => setTimeout(resolve, 50));
    const [, token] = /token=([\w-]+)/.exec(mails.at(-1).text);
    await post('/auth/reset-password', { token, password: PASSWORD }).expect(
      204,
    );

    expect((await trip(stranger)).body.status).toBe('new_account');
    await post('/auth/login', {
      email: email('fabi'),
      password: PASSWORD,
    }).expect(201);
  });

  it('needs the app that started and the link that came back, once', async () => {
    comesBack = { id: `${TAG}-gil`, email: null };
    const [mine, other] = [await start(), await start()];
    const [, code] = await callback('google', { state: mine.state, code: 'x' });

    await post('/auth/social/finish', { secret: other.secret, code }).expect(
      410,
    );
    // The secret alone does nothing before the code is traded.
    await post('/auth/social/register', {
      secret: mine.secret,
      ...form('gil'),
    }).expect(410);
    await post('/auth/social/finish', { secret: mine.secret, code }).expect(
      200,
    );
    await post('/auth/social/finish', { secret: mine.secret, code }).expect(
      410,
    );
    // The provider's answer is taken once too, and only by its provider.
    expect(await callback('google', { state: mine.state, code: 'x' })).toEqual([
      'error',
      'failed',
    ]);
    expect(await callback('github', { state: other.state, code: 'x' })).toEqual(
      ['error', 'failed'],
    );
  });

  it('goes back to the app when the student says no', async () => {
    const { state } = await start();

    expect(await callback('google', { state, error: 'access_denied' })).toEqual(
      ['error', 'cancelled'],
    );
    expect(await callback('google', {})).toEqual(['error', 'failed']);
  });

  it('forgets a trip whose time is over', async () => {
    comesBack = { id: `${TAG}-hugo`, email: email('hugo') };
    const { secret, state } = await start();
    const [, code] = await callback('google', { state, code: 'x' });
    await prisma.socialAttempt.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await post('/auth/social/finish', { secret, code }).expect(410);
    await app.get(SocialLoginService, { strict: false }).forgetOld();

    expect(await prisma.socialAttempt.count()).toBe(0);
  });
});
