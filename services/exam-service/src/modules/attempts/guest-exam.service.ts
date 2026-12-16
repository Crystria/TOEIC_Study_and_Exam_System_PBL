import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GuestExamChoice, GuestSessionRef, GuestSessionStore } from '@toeic/common';
import { QuestionBankClient } from '../../grpc/question-bank.client';
import { partStats } from '../../scoring/scoring.service';
import { TestsService } from '../tests/tests.service';
import { examSettings, inspectParts, snapshotContent, validateChoices } from './exam-content';
import { guestExamView } from './guest-exam-view';

type GuestSnapshot = {
  questionId: string;
  part: number;
  optionCodes: string[];
  correctOption: string;
}[];

function checkAnswers(questions: GuestSnapshot, answers: readonly GuestExamChoice[]) {
  validateChoices(questions, answers, (question, option) => question.optionCodes.includes(option));
  return answers;
}

@Injectable()
export class GuestExamService {
  private readonly settings: ReturnType<typeof examSettings>;

  constructor(
    private readonly tests: TestsService,
    private readonly bank: QuestionBankClient,
    private readonly sessions: GuestSessionStore,
    config: ConfigService,
  ) {
    this.settings = examSettings(config);
  }

  async list(page: number, size: number, keyword?: string) {
    const { items, total } = await this.tests.list({ page, size, keyword, includeDeleted: false });
    return { page, size, total, items: items.map(({ testId, title }) => ({ testId, title })) };
  }

  async parts(testId: string) {
    const test = await this.tests.record(testId);
    const bundle = await this.bank.getQuestionBundle(test.questions.map((q) => q.questionId));
    const parts = inspectParts(test.questions, bundle).map(({ part, items, active, errors }) => {
      let available = !errors.length;
      if (available) {
        try {
          // Nested assets must also be usable in the public projection.
          guestExamView(items, bundle, this.settings.publicBase);
        } catch (error) {
          if (!(error instanceof ConflictException)) throw error;
          available = false;
        }
      }
      return { part, totalQuestions: active.length, available };
    });
    return { testId, parts };
  }

  async start(secret: string, testId: string, part: number, durationSeconds: number) {
    const { minDuration, maxDuration, publicBase } = this.settings;
    if (
      !Number.isInteger(part) ||
      part < 1 ||
      part > 7 ||
      !Number.isInteger(durationSeconds) ||
      durationSeconds < minDuration ||
      durationSeconds > maxDuration
    )
      throw new BadRequestException();
    const test = await this.tests.record(testId);
    const { items, bundle, keys } = await snapshotContent(this.bank, test, [part], 'PART').catch(
      (error) => {
        if (error instanceof ConflictException)
          throw new ConflictException({ code: 'PART_UNAVAILABLE' });
        throw error;
      },
    );
    const content = guestExamView(items, bundle, publicBase);
    const answers = new Map(keys.answers.map((a) => [a.question_id, a.correct_option]));
    if (answers.size !== keys.answers.length)
      throw new ConflictException({ code: 'PART_UNAVAILABLE' });

    // Redis holds only what is needed to validate and grade this one Part.
    const snapshot: GuestSnapshot = content.questions.map(({ questionId, options }) => ({
      questionId,
      part,
      optionCodes: options.map(({ optionCode }) => optionCode),
      correctOption: answers.get(questionId)!,
    }));
    const session = await this.sessions.startExam(secret, snapshot, durationSeconds);
    return { ...session, part, ...content };
  }

  draft(ref: GuestSessionRef, version: number, answers: GuestExamChoice[]) {
    return this.sessions.saveDraft<GuestSnapshot>(ref, version, (snapshot) =>
      checkAnswers(snapshot, answers),
    );
  }

  submit(ref: GuestSessionRef, answers: GuestExamChoice[]) {
    // Redis selects the last confirmed draft after the server deadline.
    return this.sessions.submitExam<GuestSnapshot>(ref, answers, (snapshot, selected) => {
      const choices = new Map(
        checkAnswers(snapshot, selected).map((a) => [a.questionId, a.selectedOption]),
      );
      const [{ totalQuestions, correctCount, accuracy }] = partStats(snapshot, choices);
      const unansweredCount = snapshot.filter((q) => !choices.get(q.questionId)).length;
      return {
        correctCount,
        wrongCount: totalQuestions - correctCount - unansweredCount,
        unansweredCount,
        accuracy,
      };
    });
  }
}
