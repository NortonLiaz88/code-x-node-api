import { Module } from '@nestjs/common';
import { AccountAttemptsModule } from 'src/infra/http/security/account-attempts';
import { PrismaModule } from 'src/infra/orm/prisma/prisma.module';
import { MAILER } from './mailer';
import { MailModule } from './mail.module';
import {
  AdminPasswordController,
  PasswordResetController,
} from './password-reset.controller';
import { PasswordResetService } from './password-reset.service';
import {
  PASSWORD_RESET_STORE,
  PrismaPasswordResetStore,
} from './password-reset.store';
import { ResetPageController } from './reset-page.controller';

@Module({
  imports: [PrismaModule, MailModule, AccountAttemptsModule],
  controllers: [
    PasswordResetController,
    AdminPasswordController,
    ResetPageController,
  ],
  providers: [
    { provide: PASSWORD_RESET_STORE, useClass: PrismaPasswordResetStore },
    {
      provide: PasswordResetService,
      inject: [PASSWORD_RESET_STORE, MAILER],
      useFactory: (store, mailer) => new PasswordResetService(store, mailer),
    },
  ],
})
export class PasswordResetModule {}
