import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:toeic_mobile/features/mock_test/data_sources/local/exam_attempt_local_data_source.dart';
import 'package:toeic_mobile/features/mock_test/data_sources/test_data/mock_test_test_data_source.dart';
import 'package:toeic_mobile/features/mock_test/data_sources/test_data/test_data_mock_test_question_bank_data_source.dart';
import 'package:toeic_mobile/features/mock_test/providers/mock_test_taking_provider.dart';
import 'package:toeic_mobile/features/mock_test/repositories/test_data_mock_test_attempt_repository.dart';
import 'package:toeic_mobile/features/mock_test/repositories/test_data_mock_test_repository.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const testId = '11111111-1111-4111-8111-000000000005';
  const userId = 'review-flag-user';
  const questionId = 'mock-question-101';

  late TestDataMockTestRepository testRepository;

  TestDataMockTestAttemptRepository createAttemptRepository(String accountId) {
    return TestDataMockTestAttemptRepository(
      testRepository: testRepository,
      currentUserId: () => accountId,
      localDataSource: ExamAttemptLocalDataSource(),
      questionBankDataSource: const TestDataMockTestQuestionBankDataSource(),
    );
  }

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});

    testRepository = TestDataMockTestRepository(
      testDataSource: MockTestTestDataSource(),
    );
  });

  Future<String> createPart5Attempt(
    TestDataMockTestAttemptRepository repository,
  ) async {
    final attempt = await repository.startPartAttempt(
      testId: testId,
      parts: const [5],
      durationSeconds: 1800,
    );

    return attempt.attemptId;
  }

  test(
    'persists Review Flags across Repository instances and isolates accounts',
    () async {
      final repository = createAttemptRepository(userId);
      final attemptId = await createPart5Attempt(repository);

      await repository.saveReviewFlags(
        attemptId: attemptId,
        questionIds: const {questionId, 'mock-question-102'},
      );

      final reopenedRepository = createAttemptRepository(userId);

      expect(await reopenedRepository.loadReviewFlags(attemptId), {
        questionId,
        'mock-question-102',
      });

      final otherAccountRepository = createAttemptRepository(
        'another-review-user',
      );

      expect(await otherAccountRepository.loadReviewFlags(attemptId), isEmpty);

      final anotherAttemptId = await createPart5Attempt(reopenedRepository);

      expect(
        await reopenedRepository.loadReviewFlags(anotherAttemptId),
        isEmpty,
      );
    },
  );

  test(
    'restores Review Flags and Navigator filters after reopening Attempt',
    () async {
      final repository = createAttemptRepository(userId);
      final attemptId = await createPart5Attempt(repository);

      final firstProvider = MockTestTakingProvider(repository: repository);

      await firstProvider.loadAttempt(attemptId);

      expect(firstProvider.status, TakingStatus.loaded);

      await firstProvider.toggleReviewFlag(questionId);

      expect(firstProvider.isMarkedForReview(questionId), isTrue);
      expect(firstProvider.reviewFlagCount, 1);

      firstProvider.dispose();

      // Simulate app process restart:
      // create a new Repository and Provider using the same local storage.
      final reopenedRepository = createAttemptRepository(userId);
      final reopenedProvider = MockTestTakingProvider(
        repository: reopenedRepository,
      );

      addTearDown(reopenedProvider.dispose);

      await reopenedProvider.loadAttempt(attemptId);

      expect(reopenedProvider.status, TakingStatus.loaded);
      expect(reopenedProvider.isMarkedForReview(questionId), isTrue);

      final questionIndex = reopenedProvider.indexOfQuestion(questionId);

      expect(questionIndex, greaterThanOrEqualTo(0));

      // This Question is unanswered and flagged, so it belongs to both
      // corresponding Navigator filters.
      expect(
        reopenedProvider.unansweredQuestionIndexes,
        contains(questionIndex),
      );

      expect(reopenedProvider.reviewQuestionIndexes, contains(questionIndex));
    },
  );

  test('removing a Review Flag persists after reopening Attempt', () async {
    final repository = createAttemptRepository(userId);
    final attemptId = await createPart5Attempt(repository);

    final provider = MockTestTakingProvider(repository: repository);

    await provider.loadAttempt(attemptId);
    await provider.toggleReviewFlag(questionId);

    expect(provider.isMarkedForReview(questionId), isTrue);

    await provider.toggleReviewFlag(questionId);

    expect(provider.isMarkedForReview(questionId), isFalse);

    provider.dispose();

    final reopenedRepository = createAttemptRepository(userId);

    expect(await reopenedRepository.loadReviewFlags(attemptId), isEmpty);
  });
}
