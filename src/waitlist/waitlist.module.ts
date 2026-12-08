import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/infra/orm/prisma/prisma.module';
import {
  AdminWaitlistController,
  WaitlistController,
} from './waitlist.controller';
import { WaitlistService } from './waitlist.service';
import { PrismaWaitlistStore, WAITLIST_STORE } from './waitlist.store';

@Module({
  imports: [PrismaModule],
  controllers: [WaitlistController, AdminWaitlistController],
  providers: [
    { provide: WAITLIST_STORE, useClass: PrismaWaitlistStore },
    {
      provide: WaitlistService,
      inject: [WAITLIST_STORE],
      useFactory: (store) => new WaitlistService(store),
    },
  ],
})
export class WaitlistModule {}
