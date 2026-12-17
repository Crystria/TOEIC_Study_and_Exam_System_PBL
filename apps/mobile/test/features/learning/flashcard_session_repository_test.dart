import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:toeic_mobile/core/errors/app_exception.dart';
import 'package:toeic_mobile/features/learning/data_sources/flashcard_session_data_source.dart';
import 'package:toeic_mobile/features/learning/models/flashcard_session_dtos.dart';
import 'package:toeic_mobile/features/learning/models/learning_dtos.dart';
import 'package:toeic_mobile/features/learning/requests/flashcard_session_requests.dart';
import 'package:toeic_mobile/features/learning/repositories/api_flashcard_session_repository.dart';
import 'package:toeic_mobile/features/learning/repositories/flashcard_session_journal.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  test('creates and resumes the same user-scoped session', () async {
    final remote = _FakeFlashcardDataSource();
    final repository = ApiFlashcardSessionRepository(
      remoteDataSource: remote,
      currentUserId: () => 'user-a',
      journal: remote.journal,
    );

    final created = await repository.createSession(
      topicId: _uuid(100),
      mode: FlashcardSessionMode.newWords,
      limit: 3,
    );
    expect(created.sessionId, remote.session.sessionId);
    expect(remote.lastIdempotencyKey, isNotEmpty);

    final resumed = await repository.resumeActiveSession();
    expect(resumed?.sessionId, created.sessionId);
    final state = await remote.journal.read('user-a');
    expect(state.activeSession?.sessionId, created.sessionId);
    expect(state.activeSession?.limit, 3);
  });

  test('creates and resumes a PERSONAL-scoped session without changing the key', () async {
    final remote = _FakeFlashcardDataSource();
    final repository = ApiFlashcardSessionRepository(
      remoteDataSource: remote,
      currentUserId: () => 'user-a',
      journal: remote.journal,
    );
    final session = await repository.createSession(
      topicId: _uuid(100),
      mode: FlashcardSessionMode.review,
      limit: 8,
      scope: 'PERSONAL',
    );
    expect(session.scope, 'PERSONAL');
    expect(remote.lastCreateRequest?.scope, 'PERSONAL');
    final state = await remote.journal.read('user-a');
    expect(state.activeSession?.scope, 'PERSONAL');
    expect((await repository.resumeActiveSession())?.scope, 'PERSONAL');
  });

  test('reuses the same idempotency key after an ambiguous create failure', () async {
    final remote = _FakeFlashcardDataSource()..failFirstCreate = true;
    final repository = ApiFlashcardSessionRepository(
      remoteDataSource: remote,
      currentUserId: () => 'user-a',
      journal: remote.journal,
    );

    await expectLater(
      repository.createSession(
        topicId: _uuid(100),
        mode: FlashcardSessionMode.newWords,
        limit: 4,
      ),
      throwsStateError,
    );
    final pending = await remote.journal.read('user-a');
    final keyBeforeRetry = pending.pendingCreate!.idempotencyKey;

    final resumed = await repository.resumeActiveSession();
    expect(resumed?.sessionId, remote.session.sessionId);
    expect(remote.createIdempotencyKeys, [keyBeforeRetry, keyBeforeRetry]);
  });

  test('clears a create intent after Backend reports no eligible flashcards', () async {
    final remote = _FakeFlashcardDataSource()..noEligibleCards = true;
    final repository = ApiFlashcardSessionRepository(
      remoteDataSource: remote,
      currentUserId: () => 'user-a',
      journal: remote.journal,
    );

    await expectLater(
      repository.createSession(
        topicId: _uuid(100),
        mode: FlashcardSessionMode.review,
        limit: 10,
      ),
      throwsA(isA<AppException>().having(
        (error) => error.code,
        'code',
        'NO_ELIGIBLE_FLASHCARDS',
      )),
    );
    final state = await remote.journal.read('user-a');
    expect(state.pendingCreate, isNull);
    expect(state.activeSession, isNull);
  });

  test('retries ambiguous submit with the identical operation ID and payload', () async {
    final remote = _FakeFlashcardDataSource()..failFirstSubmit = true;
    final repository = ApiFlashcardSessionRepository(
      remoteDataSource: remote,
      currentUserId: () => 'user-a',
      journal: remote.journal,
    );
    final session = await repository.createSession(
      topicId: _uuid(100),
      mode: FlashcardSessionMode.newWords,
      limit: 2,
    );
    final reviews = [
      FlashcardSessionReviewRequestDto(vocabularyId: _uuid(1), quality: 1),
      FlashcardSessionReviewRequestDto(vocabularyId: _uuid(2), quality: 5),
    ];
    final answers = [
      FlashcardSessionAnswerRequestDto(questionId: _uuid(201), selectedOption: 'A'),
      FlashcardSessionAnswerRequestDto(questionId: _uuid(202), selectedOption: 'B'),
    ];

    await expectLater(
      repository.submitSession(sessionId: session.sessionId, reviews: reviews, answers: answers),
      throwsStateError,
    );
    final pending = (await repository.getPendingSubmitRequest(session.sessionId))!;
    final operationId = pending.operationId;
    final payload = pending.toJson();

    final completed = await repository.retryPendingSubmit(
      sessionId: session.sessionId,
      request: pending,
    );
    expect(completed.operationId, operationId);
    expect(remote.operationIds, [operationId, operationId]);
    expect(remote.submitPayloads.first, payload);
    expect(remote.submitPayloads.last, payload);
    await repository.acknowledgeCompletedSession(session.sessionId);
    expect((await remote.journal.read('user-a')).activeSession, isNull);
  });

  test('does not expose one account journal to another account', () async {
    var userId = 'user-a';
    final remote = _FakeFlashcardDataSource();
    final repository = ApiFlashcardSessionRepository(
      remoteDataSource: remote,
      currentUserId: () => userId,
      journal: remote.journal,
    );
    await repository.createSession(
      topicId: _uuid(100),
      mode: FlashcardSessionMode.newWords,
      limit: 2,
    );
    userId = 'user-b';
    repository.resetForUserScopeChange();
    expect(await repository.resumeActiveSession(), isNull);
    expect((await remote.journal.read('user-a')).activeSession, isNotNull);
    expect((await remote.journal.read('user-b')).activeSession, isNull);
  });
}

class _FakeFlashcardDataSource implements FlashcardSessionDataSource {
  _FakeFlashcardDataSource() : journal = FlashcardSessionJournal() {
    session = _buildSession(FlashcardSessionStatus.inProgress);
    completed = _buildSession(
      FlashcardSessionStatus.completed,
      result: _buildResult(),
    );
  }

  final FlashcardSessionJournal journal;
  late FlashcardSessionDto session;
  late final FlashcardSessionDto completed;
  String lastIdempotencyKey = '';
  CreateFlashcardSessionRequestDto? lastCreateRequest;
  final List<String> createIdempotencyKeys = [];
  bool failFirstCreate = false;
  bool noEligibleCards = false;
  bool failFirstSubmit = false;
  bool _submitted = false;
  final List<String> operationIds = [];
  final List<Map<String, dynamic>> submitPayloads = [];

  @override
  Future<FlashcardSessionDto> createSession({required CreateFlashcardSessionRequestDto request, required String idempotencyKey}) async {
    lastIdempotencyKey = idempotencyKey;
    lastCreateRequest = request;
    createIdempotencyKeys.add(idempotencyKey);
    if (noEligibleCards) {
      throw const AppException(
        type: AppExceptionType.conflict,
        code: 'NO_ELIGIBLE_FLASHCARDS',
        message: 'No eligible cards.',
      );
    }
    if (failFirstCreate) {
      failFirstCreate = false;
      throw StateError('simulated ambiguous create failure');
    }
    session = _buildSession(
      FlashcardSessionStatus.inProgress,
      scope: request.scope,
      mode: request.mode,
    );
    return session;
  }

  @override
  Future<FlashcardSessionDto> getSession(String sessionId) async => _submitted ? completed : session;

  @override
  Future<void> saveReviews({required String sessionId, required SaveFlashcardSessionReviewsRequestDto request}) async {}

  @override
  Future<FlashcardSessionResultDto> submitSession({required String sessionId, required SubmitFlashcardSessionRequestDto request}) async {
    operationIds.add(request.operationId);
    submitPayloads.add(request.toJson());
    if (failFirstSubmit) {
      failFirstSubmit = false;
      throw StateError('simulated ambiguous network failure');
    }
    _submitted = true;
    return _buildResult(operationId: request.operationId);
  }

  @override
  Future<void> cancelSession(String sessionId) async {}
}

FlashcardSessionDto _buildSession(
  FlashcardSessionStatus status, {
  FlashcardSessionResultDto? result,
  String scope = 'SHARED',
  FlashcardSessionMode mode = FlashcardSessionMode.newWords,
}) {
  const topicId = '00000000-0000-4000-8000-000000000100';
  final words = List.generate(2, (index) => LearningVocabularyDto(
    vocabularyId: _uuid(index + 1),
    topicId: topicId,
    word: 'word-$index',
    phonetic: '',
    definition: 'meaning-$index',
    example: '',
    audioUrl: '',
    imageUrl: '',
  ));
  final questions = List.generate(2, (index) => FlashcardSessionQuestionDto(
    questionId: _uuid(index + 201),
    vocabularyId: _uuid(index + 1),
    prompt: 'prompt-$index',
    direction: index == 0 ? FlashcardQuizDirection.meaningConfirmation : FlashcardQuizDirection.wordToMeaning,
    options: const [
      FlashcardSessionOptionDto(code: 'A', text: 'A'),
      FlashcardSessionOptionDto(code: 'B', text: 'B'),
    ],
  ));
  return FlashcardSessionDto(
    sessionId: _uuid(500),
    topicId: topicId,
    scope: scope,
    mode: mode,
    status: status,
    startedAt: DateTime.utc(2026, 12, 17),
    expiresAt: DateTime.utc(2026, 12, 18),
    vocabularies: words,
    quiz: questions,
    reviews: const [],
    result: result,
  );
}

FlashcardSessionResultDto _buildResult({String operationId = '00000000-0000-4000-8000-000000000999'}) =>
    FlashcardSessionResultDto(
      sessionId: _uuid(500),
      operationId: operationId,
      quizScore: 1,
      quizTotal: 2,
      completedAt: DateTime.utc(2026, 12, 17),
      answers: const [
        FlashcardSessionAnswerResultDto(questionId: '00000000-0000-4000-8000-000000000201', selectedOption: 'A', correctOption: 'A', isCorrect: true),
        FlashcardSessionAnswerResultDto(questionId: '00000000-0000-4000-8000-000000000202', selectedOption: 'B', correctOption: 'A', isCorrect: false),
      ],
    );

String _uuid(int value) =>
    '00000000-0000-4000-8000-${value.toString().padLeft(12, '0')}';
