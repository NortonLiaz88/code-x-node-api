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
  ExplanationReadDto,
  ReadExplanationDto,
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
  @ApiResponse({ status: 400, description: 'The lesson is an explanation' })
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
  @ApiResponse({ status: 400, description: 'The lesson is an explanation' })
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

  @Post('read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark an explanation as read' })
  @ApiResponse({ status: 200, type: ExplanationReadDto })
  @ApiResponse({ status: 400, description: 'The lesson is not an explanation' })
  @ApiResponse({ status: 404, description: 'No such lesson or active course' })
  public async read(
    @CurrentUser() user: any,
    @Body() readExplanationDto: ReadExplanationDto,
  ): Promise<ExplanationReadDto> {
    return await this.userActivitiesService.read(
      user.payload.id,
      readExplanationDto,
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
