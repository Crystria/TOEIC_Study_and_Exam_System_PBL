import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, JwtPayload, RoleCode, Roles } from '@toeic/common';
import { CreateTestDto } from './dto/create-test.dto';
import { ListTestsQueryDto } from './dto/list-tests-query.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { TestsService } from './tests.service';

@ApiTags('tests')
@Controller('tests')
export class TestsController {
  constructor(private readonly testsService: TestsService) {}

  @Post('media/presign')
  @Roles(RoleCode.CONTENT_ADMIN)
  @ApiBearerAuth()
  presignAudio() {
    return this.testsService.presignAudio();
  }
  @Get()
  @ApiOperation({ summary: 'Danh sách đề thi' })
  list(@Query() query: ListTestsQueryDto, @CurrentUser() user: JwtPayload) {
    return this.testsService.list(
      query,
      user.roles.some((r) => r === RoleCode.CONTENT_ADMIN || r === RoleCode.SYSTEM_ADMIN),
    );
  }

  @Get('question-usage/:questionId')
  @Roles(RoleCode.CONTENT_ADMIN)
  @ApiBearerAuth()
  questionUsage(@Param('questionId') questionId: string) {
    return this.testsService.questionUsage(questionId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết cấu trúc đề thi' })
  findById(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
    @Query('includeDrafts') includeDrafts?: string,
  ) {
    return this.testsService.findById(
      id,
      includeDrafts === 'true' &&
        user.roles.some((r) => r === RoleCode.CONTENT_ADMIN || r === RoleCode.SYSTEM_ADMIN),
    );
  }

  @ApiBearerAuth()
  @Roles(RoleCode.CONTENT_ADMIN)
  @Post()
  @ApiOperation({ summary: 'Tạo đề thi' })
  create(@Body() dto: CreateTestDto, @CurrentUser('sub') userId: string) {
    return this.testsService.create(dto, userId);
  }

  @ApiBearerAuth()
  @Roles(RoleCode.CONTENT_ADMIN)
  @Patch(':id')
  @ApiOperation({ summary: 'Cập nhật đề thi / cấu trúc' })
  update(@Param('id') id: string, @Body() dto: UpdateTestDto) {
    return this.testsService.update(id, dto);
  }
  @Delete(':id')
  @Roles(RoleCode.CONTENT_ADMIN)
  remove(@Param('id') id: string) {
    return this.testsService.remove(id);
  }
}
