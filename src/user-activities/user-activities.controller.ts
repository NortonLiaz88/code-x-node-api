import { Controller, Get, Post, Body, Param, Delete } from '@nestjs/common';
import { UserActivitiesService } from './user-activities.service';
import {
  RegistertUserActivityDto,
  UserActivityResponseDto,
} from './dto/update-user-activity.dto';
import { CurrentUser } from 'src/main/decorators/current-user.decorator';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

@ApiBearerAuth()
@ApiTags('user-activities')
@Controller('user-activities')
export class UserActivitiesController {
  constructor(private readonly userActivitiesService: UserActivitiesService) {}

  @Post()
  public async create(
    @CurrentUser() user: any,
    @Body() createUserActivityDto: RegistertUserActivityDto,
  ): Promise<UserActivityResponseDto> {
    return await this.userActivitiesService.create(
      user.payload.id,
      createUserActivityDto,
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
