import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from 'src/main/usecases/auth/auth.guard';
import { Roles } from 'src/main/usecases/auth/roles.guard';
import { FieldErrorsDto } from 'src/main/dto/error/field-errors';
import { pagePolicy } from 'src/web/page';
import { WAITLIST_RATE_LIMIT } from 'src/infra/http/security/rate-limits';
import { JoinWaitlistDto } from './dto/join-waitlist.dto';
import {
  WAITLIST_CONSENT_TEXT,
  WAITLIST_CONSENT_VERSION,
} from './waitlist-consent';
import { WAITLIST_SCRIPT, waitlistPage } from './waitlist-page';
import { WaitlistService } from './waitlist.service';

@ApiTags('waitlist')
@Controller('waitlist')
export class WaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Public()
  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Content-Security-Policy', pagePolicy(WAITLIST_SCRIPT))
  @ApiOperation({ summary: 'The public page with the waitlist form' })
  @ApiProduces('text/html')
  page() {
    return waitlistPage();
  }

  @Public()
  @Get('consent')
  @ApiOperation({
    summary: 'The consent text to show next to the form',
    description: 'POST /waitlist must send `version` as `consentVersion`.',
  })
  consent() {
    return { version: WAITLIST_CONSENT_VERSION, text: WAITLIST_CONSENT_TEXT };
  }

  @Public()
  @Throttle(WAITLIST_RATE_LIMIT)
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Join the beta waitlist',
    description:
      'Answers the same whether or not the email is already on the list.',
  })
  @ApiResponse({ status: 202 })
  @ApiResponse({ status: 400, type: FieldErrorsDto })
  @ApiResponse({ status: 429, description: 'Too many tries from this IP' })
  join(@Body() body: JoinWaitlistDto) {
    return this.waitlist.join(body);
  }
}

@ApiBearerAuth()
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/waitlist')
export class AdminWaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}

  @Get()
  @ApiOperation({ summary: 'Everyone on the waitlist, oldest first' })
  list() {
    return this.waitlist.list();
  }

  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="codex-waitlist.csv"')
  @ApiOperation({ summary: 'The waitlist as a CSV file' })
  @ApiProduces('text/csv')
  exportCsv() {
    return this.waitlist.exportCsv();
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove someone from the list, when they ask (LGPD)',
  })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 404, description: 'No such entry' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.waitlist.remove(id);
  }
}
