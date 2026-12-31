import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { ProgressService } from './progress.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/main/decorators/current-user.decorator';
import { StudyMonthDto, StudyYearDto } from './dto/study-calendar.dto';
import { Roles } from 'src/main/usecases/auth/roles.guard';

@ApiBearerAuth()
@ApiTags('progress')
@Controller('progress')
export class ProgressController {
  constructor(private readonly progressService: ProgressService) {}

  @Roles('ADMIN')
  @Post()
  create(@Body() createProgressDto: any) {
    return this.progressService.create(createProgressDto);
  }

  @Roles('ADMIN')
  @Get()
  findAll() {
    return this.progressService.findAll();
  }

  @Roles('ADMIN')
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.progressService.findOne(+id);
  }

  @Get('/calendar/:month')
  getActivityMonthCalendar(
    @CurrentUser() currentUser: any,
    @Param() { month }: StudyMonthDto,
    @Query() { year }: StudyYearDto,
  ) {
    // The pipe checks the values and leaves them as text.
    return this.progressService.getActivityMonthCalendar(
      currentUser.payload.id,
      +month,
      year && +year,
    );
  }

  @Roles('ADMIN')
  @Patch(':id')
  update(@Param('id') id: string, @Body() _updateProgressDto: any) {
    return this.progressService.update(+id);
  }

  @Roles('ADMIN')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.progressService.remove(+id);
  }
}
