import { Module } from '@nestjs/common';
import { ProfileService } from './profile.service';
import { ProfileController } from './profile.controller';
import { PrismaModule } from 'src/infra/orm/prisma/prisma.module';
import { ProgressModule } from 'src/progress/progress.module';

@Module({
  imports: [PrismaModule, ProgressModule],
  controllers: [ProfileController],
  providers: [ProfileService],
})
export class ProfileModule {}
