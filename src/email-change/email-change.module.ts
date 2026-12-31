import { Module } from '@nestjs/common';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { PrismaModule } from 'src/infra/orm/prisma/prisma.module';
import { MailModule } from 'src/password-reset/mail.module';
import { MAILER } from 'src/password-reset/mailer';
import { EmailChangeController } from './email-change.controller';
import { EmailChangeService } from './email-change.service';
import {
  EMAIL_CHANGE_STORE,
  PrismaEmailChangeStore,
} from './email-change.store';

@Module({
  imports: [PrismaModule, MailModule],
  controllers: [EmailChangeController],
  providers: [
    { provide: EMAIL_CHANGE_STORE, useClass: PrismaEmailChangeStore },
    {
      provide: EmailChangeService,
      inject: [EMAIL_CHANGE_STORE, MAILER, PrismaClientService],
      useFactory: (store, mailer, prisma) =>
        new EmailChangeService(store, mailer, prisma),
    },
  ],
})
export class EmailChangeModule {}
