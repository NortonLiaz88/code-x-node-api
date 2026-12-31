import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from 'src/main/decorators/current-user.decorator';
import { FieldErrorsDto } from 'src/main/dto/error/field-errors';
import { SessionOverDto } from 'src/main/dto/auth/session-over';
import {
  EMAIL_CODE_RATE_LIMIT,
  EMAIL_CODE_TRY_RATE_LIMIT,
} from 'src/infra/http/security/rate-limits';
import {
  ConfirmEmailChangeDto,
  EmailChangedDto,
  EmailChangeProblemDto,
  PendingEmailChangeDto,
  PendingEmailChangeResponseDto,
  RequestEmailChangeDto,
} from './dto/email-change.dto';
import { EmailChangeService } from './email-change.service';

@ApiBearerAuth()
@ApiTags('profile')
@Controller('profile/me/email-change')
export class EmailChangeController {
  constructor(private readonly emailChange: EmailChangeService) {}

  @Post()
  @HttpCode(200)
  @Throttle(EMAIL_CODE_RATE_LIMIT)
  @ApiOperation({
    summary: 'Ask to change the email: a code goes to the current email',
    description:
      'The code has 6 digits, works for 15 minutes and once, and only for ' +
      'the email asked for here. Asking again ends the earlier code.',
  })
  @ApiResponse({ status: 200, type: PendingEmailChangeDto })
  @ApiResponse({
    status: 400,
    type: FieldErrorsDto,
    description: 'Not an email, or the email the account already has',
  })
  @ApiResponse({ status: 401, type: SessionOverDto })
  @ApiResponse({
    status: 409,
    type: FieldErrorsDto,
    description: 'Another account has the email; `fields` names `email`',
  })
  @ApiResponse({
    status: 429,
    type: EmailChangeProblemDto,
    description: 'Too many codes for this student or this mailbox',
  })
  @ApiResponse({
    status: 503,
    type: EmailChangeProblemDto,
    description: 'The email could not be sent; no code was kept',
  })
  async request(@CurrentUser() user: any, @Body() body: RequestEmailChangeDto) {
    return this.emailChange.request(user.payload.id, body.email, user);
  }

  @Get()
  @ApiOperation({
    summary: 'The request whose code can still be typed, if there is one',
  })
  @ApiResponse({ status: 200, type: PendingEmailChangeResponseDto })
  @ApiResponse({ status: 401, type: SessionOverDto })
  async pending(@CurrentUser() user: any) {
    return { pending: await this.emailChange.pending(user.payload.id, user) };
  }

  @Post('confirm')
  @HttpCode(200)
  @Throttle(EMAIL_CODE_TRY_RATE_LIMIT)
  @ApiOperation({
    summary: 'Change the email with the code',
    description:
      'Every other session of the student ends; the one that sent the code ' +
      'stays. Both addresses get a message. A code can be tried 5 times.',
  })
  @ApiResponse({ status: 200, type: EmailChangedDto })
  @ApiResponse({
    status: 400,
    type: FieldErrorsDto,
    description:
      'Wrong code, or a code that is too old, used or tried 5 times; ' +
      '`fields` names `code`',
  })
  @ApiResponse({ status: 401, type: SessionOverDto })
  @ApiResponse({
    status: 409,
    type: FieldErrorsDto,
    description:
      'Someone else got the email meanwhile; `fields` names `email` and ' +
      'the code is over',
  })
  async confirm(@CurrentUser() user: any, @Body() body: ConfirmEmailChangeDto) {
    return this.emailChange.confirm(user.payload.id, body.code, user);
  }
}
