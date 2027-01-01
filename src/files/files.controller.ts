import { Controller, Get, Logger, Res } from '@nestjs/common';
import { Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { APP_DOWNLOAD_RATE_LIMIT } from 'src/infra/http/security/rate-limits';
import { MinioService } from './minio.service';
import { Public } from 'src/main/usecases/auth/auth.guard';

@ApiTags('app')
@Controller('app')
export class FileController {
  private readonly logger = new Logger(FileController.name);

  constructor(private readonly minioService: MinioService) {}

  @Get()
  @Public()
  @Throttle(APP_DOWNLOAD_RATE_LIMIT)
  async get(@Res() res: Response) {
    try {
      const fileStream = await this.minioService.getObjectStream(
        'app/app-release.apk',
      );

      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="app.apk"');

      // Envie o stream diretamente para a resposta
      fileStream.pipe(res);
    } catch (error) {
      this.logger.error(`The app's APK could not be read: ${error}`);
      res.status(404).send({ message: 'File not found' });
    }
  }
}
