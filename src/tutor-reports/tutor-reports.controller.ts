import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ProfileId } from 'src/main/decorators/profile-id.decorator';
import { Roles } from 'src/main/usecases/auth/roles.guard';
import { FieldErrorsDto } from 'src/main/dto/error/field-errors';
import { REPORT_RATE_LIMIT } from 'src/infra/http/security/rate-limits';
import { ReportAnswerDto } from './dto/report-answer.dto';
import { TutorReportsService } from './tutor-reports.service';

@ApiBearerAuth()
@ApiTags('chat')
@Controller('chat/sessions')
export class TutorReportsController {
  constructor(private readonly reports: TutorReportsService) {}

  @Throttle(REPORT_RATE_LIMIT)
  @Post(':referenceId/reports')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Report one of the tutor's answers" })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 400, type: FieldErrorsDto })
  @ApiResponse({ status: 404, description: 'Not one of your conversations' })
  report(
    @ProfileId() profileId: number,
    @Param('referenceId') referenceId: string,
    @Body() body: ReportAnswerDto,
  ) {
    return this.reports.report(profileId, referenceId, body);
  }
}

@ApiBearerAuth()
@ApiTags('admin')
@Roles('ADMIN')
@Controller('admin/tutor-reports')
export class AdminTutorReportsController {
  constructor(private readonly reports: TutorReportsService) {}

  @Get()
  @ApiOperation({ summary: 'Reported tutor answers, newest first' })
  list() {
    return this.reports.list();
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a report once it has been reviewed' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 404, description: 'No such report' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.reports.remove(id);
  }
}
