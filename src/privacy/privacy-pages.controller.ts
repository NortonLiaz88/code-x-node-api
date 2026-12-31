import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Public } from 'src/main/usecases/auth/auth.guard';
import { pagePolicy } from 'src/web/page';
import {
  DELETE_ACCOUNT_SCRIPT,
  deleteAccountPage,
  privacyPage,
} from './privacy-pages';

@ApiTags('privacy')
@Controller()
export class PrivacyPagesController {
  @Public()
  @Get('privacidade')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', pagePolicy())
  @ApiOperation({ summary: 'The privacy policy as a public page' })
  @ApiProduces('text/html')
  privacy() {
    return privacyPage();
  }

  @Public()
  @Get('apagar-conta')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', pagePolicy(DELETE_ACCOUNT_SCRIPT))
  @ApiOperation({ summary: 'The public page that deletes an account' })
  @ApiProduces('text/html')
  deleteAccount() {
    return deleteAccountPage();
  }
}
