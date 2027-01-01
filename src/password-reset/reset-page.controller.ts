import { Controller, Get, Header } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Public } from 'src/main/usecases/auth/auth.guard';
import { pagePolicy } from 'src/web/page';
import { RESET_PAGE_SCRIPT, resetPage } from './reset-page';

@ApiTags('auth')
@Controller()
export class ResetPageController {
  @Public()
  @Get('reset-password')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', pagePolicy(RESET_PAGE_SCRIPT))
  @ApiOperation({ summary: 'The page that opens the app from a reset email' })
  @ApiProduces('text/html')
  page() {
    return resetPage();
  }
}
