import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';
import { PasswordResetModule } from 'src/password-reset/password-reset.module';
import { PasswordResetService } from 'src/password-reset/password-reset.service';
import { EmailChangeModule } from './email-change.module';
import { EmailChangeService } from './email-change.service';

// The service is built by hand in the module, so nothing else shows that
// Nest gives it what it needs.
describe('EmailChangeModule', () => {
  it('gives the service the database, the one mailer and its hourly cleaning', async () => {
    const prisma = {};
    const moduleRef = await Test.createTestingModule({
      imports: [
        ScheduleModule.forRoot(),
        EmailChangeModule,
        PasswordResetModule,
      ],
    })
      .overrideProvider(PrismaClientService)
      .useValue(prisma)
      .compile();
    const app = moduleRef.createNestApplication({ logger: false });
    await app.init();

    const service: any = app.get(EmailChangeService);
    expect(service.prisma).toBe(prisma);
    expect(service.mailer).toBe((app.get(PasswordResetService) as any).mailer);
    const jobs = app.get(SchedulerRegistry).getCronJobs();
    expect([...jobs.values()].map((job) => job.cronTime.source)).toEqual([
      '0 0-23/1 * * *',
    ]);

    await app.close();
  });
});
