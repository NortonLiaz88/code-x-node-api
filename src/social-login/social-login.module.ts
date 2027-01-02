import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { TokenGeneratorAdapter } from 'src/infra/cryptography/token-generator';
import {
  AccountAttempts,
  AccountAttemptsModule,
} from 'src/infra/http/security/account-attempts';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { PrismaModule } from 'src/infra/orm/prisma/prisma.module';
import { UserPostgresRepository } from 'src/infra/postgresql/user.repository';
import { AuthModule } from 'src/main/usecases/auth/auth.module';
import { AuthService } from 'src/main/usecases/auth/auth.service';
import { UserModule } from 'src/main/usecases/user/user.module';
import { MailModule } from 'src/password-reset/mail.module';
import { MAILER } from 'src/password-reset/mailer';
import { UserService } from 'src/service/user/user.service';
import { SocialProviders } from './providers';
import { socialLoginConfig } from './social-login.config';
import { SocialLoginController } from './social-login.controller';
import { SocialLoginService } from './social-login.service';
import { SocialLoginStore } from './social-login.store';

@Module({
  imports: [
    PrismaModule,
    HttpModule,
    MailModule,
    AuthModule,
    UserModule,
    AccountAttemptsModule,
  ],
  controllers: [SocialLoginController],
  providers: [
    SocialLoginStore,
    SocialProviders,
    {
      provide: SocialLoginService,
      inject: [
        SocialLoginStore,
        SocialProviders,
        AuthService,
        UserService,
        AccountAttempts,
        PrismaClientService,
        MAILER,
      ],
      useFactory: (store, providers, auth, users, attempts, prisma, mailer) =>
        new SocialLoginService(
          store,
          providers,
          auth,
          users,
          attempts,
          new UserPostgresRepository(prisma),
          new TokenGeneratorAdapter(new JwtService()),
          mailer,
          socialLoginConfig(),
        ),
    },
  ],
})
export class SocialLoginModule {}
