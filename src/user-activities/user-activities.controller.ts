import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { UserActivitiesService } from './user-activities.service';
import {
  RegistertUserActivityDto,
  RevealAnswerDto,
  RevealedAnswerDto,
  UserActivityResponseDto,
} from './dto/update-user-activity.dto';
import { CurrentUser } from 'src/main/decorators/current-user.decorator';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

@ApiBearerAuth()
@ApiTags('user-activities')
@Controller('user-activities')
export class UserActivitiesController {
  constructor(private readonly userActivitiesService: UserActivitiesService) {}

  @Post()
  @ApiOperation({ summary: 'Grade an answer to a lesson' })
  @ApiResponse({ status: 201, type: UserActivityResponseDto })
  @ApiResponse({ status: 404, description: 'No such lesson or active course' })
  public async create(
    @CurrentUser() user: any,
    @Body() createUserActivityDto: RegistertUserActivityDto,
  ): Promise<UserActivityResponseDto> {
    return await this.userActivitiesService.create(
      user.payload.id,
      createUserActivityDto,
    );
  }

  @Post('answer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Show a lesson's answer after 3 wrong answers" })
  @ApiResponse({ status: 200, type: RevealedAnswerDto })
  @ApiResponse({ status: 404, description: 'No such lesson or active course' })
  @ApiResponse({ status: 409, description: 'Fewer than 3 wrong answers' })
  public async revealAnswer(
    @CurrentUser() user: any,
    @Body() revealAnswerDto: RevealAnswerDto,
  ): Promise<RevealedAnswerDto> {
    return await this.userActivitiesService.revealAnswer(
      user.payload.id,
      revealAnswerDto,
    );
  }

  @Get()
  findAll() {
    return this.userActivitiesService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.userActivitiesService.findOne(+id);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.userActivitiesService.remove(+id);
  }
}
