import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from 'src/main/decorators/current-user.decorator';
import { CurrentSession, Roles } from 'src/main/usecases/auth/roles.guard';
import { FieldErrorsDto } from 'src/main/dto/error/field-errors';
import { PROBLEM_REPORT_RATE_LIMIT } from 'src/infra/http/security/rate-limits';
import {
  ProblemReportDto,
  ResolveProblemReportDto,
} from './dto/problem-report.dto';
import {
  ProblemReportDailyLimitDto,
  ProblemReportSentDto,
  ProblemReportsService,
} from './problem-reports.service';

@ApiBearerAuth()
@ApiTags('problem-reports')
@Controller('problem-reports')
export class ProblemReportsController {
  constructor(private readonly reports: ProblemReportsService) {}

  @CurrentSession()
  @Throttle(PROBLEM_REPORT_RATE_LIMIT)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Tell whoever runs CodeXLogi that something is wrong',
    description:
      "For the app, a lesson or anything else. A tutor's answer has its own report: `POST /chat/sessions/:referenceId/reports`.",
  })
  @ApiResponse({ status: 201, type: ProblemReportSentDto })
  @ApiResponse({ status: 400, type: FieldErrorsDto })
  @ApiResponse({
    status: 429,
    type: ProblemReportDailyLimitDto,
    description:
      "The student sent the day's reports (`error` is `PROBLEM_REPORT_DAILY_LIMIT`), or 3 in a minute; show `message`",
  })
  report(@CurrentUser() user, @Body() body: ProblemReportDto) {
    return this.reports.report(user.payload.id, body);
  }
}

@ApiBearerAuth()
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/problem-reports')
export class AdminProblemReportsController {
  constructor(private readonly reports: ProblemReportsService) {}

  @Get()
  @ApiOperation({
    summary: 'Problem reports: the open ones first, then the newest first',
    description:
      '`userId` is the account that sent it, to answer the student by email.',
  })
  @ApiQuery({ name: 'page', required: false, example: 1 })
  list(@Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number) {
    return this.reports.list(page);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Mark a report as done, or open it again' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 400, type: FieldErrorsDto })
  @ApiResponse({ status: 404, description: 'No such report' })
  resolve(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ResolveProblemReportDto,
  ) {
    return this.reports.resolve(id, body.resolved);
  }
}
