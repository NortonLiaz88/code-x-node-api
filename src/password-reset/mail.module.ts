import { Module } from '@nestjs/common';
import { makeMailer, MAILER } from './mailer';

/** One mailer for every module that sends email. */
@Module({
  providers: [{ provide: MAILER, useFactory: () => makeMailer() }],
  exports: [MAILER],
})
export class MailModule {}
