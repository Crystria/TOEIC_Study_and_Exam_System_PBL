import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TestAudioService } from './test-audio.service';
import { Prisma } from '../../generated/prisma';
import { QuestionBankClient } from '../../grpc/question-bank.client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateTestDto } from './dto/create-test.dto';
import { ListTestsQueryDto } from './dto/list-tests-query.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { assertBundle, publicationErrors } from './test-rules';

@Injectable()
export class TestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bank: QuestionBankClient,
    private readonly audio?: TestAudioService,
  ) {}
  async questionUsage(questionId: string) {
    const counts = await this.prisma.test.groupBy({
      by: ['isDraft'],
      where: { deletedAt: null, questions: { some: { questionId } } },
      _count: { _all: true },
    });
    const drafts = counts.find((row) => row.isDraft)?._count._all ?? 0;
    const published = counts.find((row) => !row.isDraft)?._count._all ?? 0;
    return { questionId, inUse: drafts + published > 0, drafts, published };
  }
  presignAudio() {
    return this.audio!.presign();
  }
  async list(query: ListTestsQueryDto, admin = false) {
    if (query.includeDeleted && !admin)
      throw new ForbiddenException('includeDeleted requires an admin role');
    const showDrafts = admin && query.includeDrafts === true;
    const where: Prisma.TestWhereInput = {
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(showDrafts && !query.status ? {} : { isDraft: showDrafts && query.status === 'DRAFT' }),
      ...(query.keyword
        ? {
            OR: [
              { title: { contains: query.keyword, mode: 'insensitive' } },
              { code: { contains: query.keyword, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.test.findMany({
        where,
        include: { _count: { select: { questions: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.size,
        take: query.size,
      }),
      this.prisma.test.count({ where }),
    ]);
    return {
      items: items.map((t) => ({
        testId: t.id,
        code: t.code,
        source: t.source,
        isDraft: t.isDraft,
        title: t.title,
        durationSeconds: t.durationSeconds,
        createdAt: t.createdAt,
        deletedAt: t.deletedAt,
        totalQuestions: t._count.questions,
      })),
      total,
      page: query.page,
      size: query.size,
      totalPages: Math.ceil(total / query.size),
    };
  }
  async record(
    id: string,
    tx: Prisma.TransactionClient = this.prisma,
    includeDeleted = false,
    allowDraft = includeDeleted,
  ) {
    const test = await tx.test.findFirst({
      where: {
        id,
        ...(allowDraft ? {} : { isDraft: false }),
        ...(includeDeleted ? {} : { deletedAt: null }),
      },
      include: { questions: { orderBy: { orderNo: 'asc' } } },
    });
    if (!test) throw new NotFoundException('Test not found');
    return test;
  }
  async findById(id: string, admin = false) {
    const t = await this.record(id, this.prisma, admin);
    return {
      testId: t.id,
      ...(admin && t.fullAudioKey ? { fullAudioUrl: this.audio!.url(t.fullAudioKey) } : {}),
      code: t.code,
      source: t.source,
      isDraft: t.isDraft,
      title: t.title,
      durationSeconds: t.durationSeconds,
      deletedAt: t.deletedAt,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      questions: t.questions.map(({ questionId, orderNo, part }) => ({
        questionId,
        orderNo,
        part,
      })),
    };
  }
  private async validate(dto: CreateTestDto) {
    const errors = publicationErrors(
      dto.questions ?? [],
      dto.durationSeconds,
      !!dto.isDraft,
      dto.isDraft !== undefined,
    );
    if (dto.isDraft === null) errors.push('Trạng thái không hợp lệ.');
    if (!dto.title?.trim()) errors.push('Title is required');
    if (errors.length) throw new BadRequestException({ message: errors[0], details: errors });
    if (dto.isDraft) return;
    assertBundle(
      dto.questions,
      await this.bank.getQuestionBundle(dto.questions.map((q) => q.questionId)),
    );
  }
  private async write<T>(operation: Promise<T>) {
    try {
      return await operation;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        String(error.meta?.target).includes('code')
      )
        throw new ConflictException('Mã đề đã tồn tại. Mở đề đó để thêm Part hoặc chọn mã khác.');
      throw error;
    }
  }
  async create(dto: CreateTestDto, createdBy?: string) {
    await this.validate(dto);
    if (dto.fullAudioKey) await this.audio!.verify(dto.fullAudioKey);
    const t = await this.write(
      this.prisma.test.create({
        data: {
          title: dto.title.trim(),
          fullAudioKey: dto.fullAudioKey,
          code: dto.code?.trim().toUpperCase() || null,
          source: dto.source?.trim() || null,
          isDraft: dto.isDraft ?? false,
          durationSeconds: dto.durationSeconds,
          createdBy,
          questions: { create: dto.questions },
        },
      }),
    );
    return this.findById(t.id, true);
  }
  async update(id: string, dto: UpdateTestDto) {
    if (dto.title === null || dto.durationSeconds === null || dto.questions === null)
      throw new BadRequestException('Required test fields cannot be null');
    if (dto.fullAudioKey) await this.audio!.verify(dto.fullAudioKey);
    await this.write(
      this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT test_id FROM tests WHERE test_id = ${id} FOR UPDATE`;
          const t = await this.record(id, tx, false, true);
          await this.validate({
            title: dto.title ?? t.title,
            isDraft: dto.isDraft ?? t.isDraft,
            durationSeconds: dto.durationSeconds ?? t.durationSeconds,
            questions: dto.questions ?? t.questions,
          });
          if (dto.questions) await tx.testQuestion.deleteMany({ where: { testId: id } });
          await tx.test.update({
            where: { id },
            data: {
              title: dto.title?.trim(),
              fullAudioKey: dto.fullAudioKey,
              code: dto.code === undefined ? undefined : dto.code?.trim().toUpperCase() || null,
              source: dto.source === undefined ? undefined : dto.source?.trim() || null,
              isDraft: dto.isDraft ?? t.isDraft,
              durationSeconds: dto.durationSeconds,
              questions: dto.questions ? { create: dto.questions } : undefined,
            },
          });
        },
        { timeout: 20_000 },
      ),
    );
    return this.findById(id, true);
  }
  async remove(id: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT test_id FROM tests WHERE test_id = ${id} FOR UPDATE`;
      await this.record(id, tx, false, true);
      await tx.test.update({ where: { id }, data: { deletedAt: new Date() } });
    });
    return { success: true };
  }
}
