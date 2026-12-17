import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/learning/models/flashcard_session_dtos.dart';
import 'package:toeic_mobile/features/learning/models/learning_dtos.dart';
import 'package:toeic_mobile/features/learning/providers/flashcard_session_provider.dart';
import 'package:toeic_mobile/features/learning/requests/flashcard_session_requests.dart';
import 'package:toeic_mobile/features/learning/repositories/flashcard_session_repository.dart';
import 'package:toeic_mobile/features/learning/repositories/learning_local_state_repository.dart';
import 'package:toeic_mobile/features/learning/models/learning_progress.dart';

void main() {
  test('persists each card rating before advancing and submits Backend result', () async {
    final repository = _FakeFlashcardSessionRepository();
    final provider = FlashcardSessionProvider(repository: repository);

    await provider.startSession(
      topicId: _uuid(100),
      mode: FlashcardSessionMode.newWords,
      limit: 2,
    );
    expect(provider.status, FlashcardSessionUiStatus.flashcards);
    expect(provider.cards, hasLength(2));

    await provider.rateCurrentCard(1);
    expect(repository.savedReviews, hasLength(1));
    expect(provider.qualityFor(_uuid(1)), 1);
    provider.goToNextCard();
    expect(provider.currentCard?.vocabularyId, _uuid(2));

    await provider.rateCurrentCard(5);
    provider.goToNextCard();
    expect(provider.status, FlashcardSessionUiStatus.quiz);

    provider.selectAnswer('A');
    final firstQuestionId = provider.currentQuestion!.questionId;
    provider.goToNextQuestion();
    expect(provider.questionIndex, 1);
    expect(provider.currentQuestion!.questionId, isNot(firstQuestionId));
    provider.selectAnswer('B');
    expect(provider.canSubmit, isTrue);
    await provider.submitQuiz();

    expect(provider.status, FlashcardSessionUiStatus.completed);
    expect(provider.result?.quizScore, 1);
    expect(repository.submitCalls, 1);
  });

  test('reports the actual context when a same-topic session has a different scope and mode', () async {
    final activeSession = _fixture(
      scope: 'PERSONAL',
      mode: FlashcardSessionMode.review,
    );
    final repository = _FakeFlashcardSessionRepository(
      activeSession: activeSession,
    );
    final provider = FlashcardSessionProvider(repository: repository);

    await provider.startSession(
      topicId: _uuid(100),
      mode: FlashcardSessionMode.newWords,
      scope: 'SHARED',
      limit: 5,
    );

    expect(provider.resumedExistingSession, isTrue);
    expect(provider.resumedWithDifferentContext, isTrue);
    expect(provider.topicId, _uuid(100));
    expect(provider.mode, FlashcardSessionMode.review);
    expect(provider.scope, 'PERSONAL');
    expect(provider.requestedMode, FlashcardSessionMode.newWords);
    expect(provider.requestedScope, 'SHARED');
    expect(provider.requestedLimit, 5);
    expect(provider.cards, hasLength(2));
  });

  test('does not label a restored session with the newly selected topic', () async {
    final activeSession = _fixture(topicId: _uuid(999));
    final repository = _FakeFlashcardSessionRepository(
      activeSession: activeSession,
    );
    final provider = FlashcardSessionProvider(repository: repository);

    await provider.startSession(
      topicId: _uuid(100),
      topicName: 'Topic requested',
      mode: FlashcardSessionMode.newWords,
      limit: 2,
    );

    expect(provider.resumedExistingSession, isTrue);
    expect(provider.resumedWithDifferentContext, isTrue);
    expect(provider.topicId, _uuid(999));
    expect(provider.topicName, isEmpty);
    expect(provider.requestedTopicId, _uuid(100));
  });

  test('records a successful Session review in the local daily-goal cache', () async {
    final repository = _FakeFlashcardSessionRepository();
    final localState = _RecordingLearningLocalStateRepository();
    var refreshCount = 0;
    final provider = FlashcardSessionProvider(
      repository: repository,
      localStateRepository: localState,
      onLocalProgressPersisted: () async { refreshCount++; },
    );

    await provider.startSession(
      topicId: _uuid(100),
      topicName: 'Topic A',
      mode: FlashcardSessionMode.newWords,
      limit: 2,
    );
    await provider.rateCurrentCard(5);

    expect(localState.records, hasLength(1));
    expect(localState.records.single['wordId'], _uuid(1));
    expect(localState.records.single['topicName'], 'Topic A');
    expect(localState.records.single['grade'], 5);
    expect(refreshCount, 1);
  });
}

class _RecordingLearningLocalStateRepository implements LearningLocalStateRepository {
  final List<Map<String, Object?>> records = [];

  @override
  Future<LearningVocabularyProgress> recordStudiedVocabulary({
    required String wordId,
    required String word,
    required String phonetic,
    required String definition,
    required String example,
    required String audioUrl,
    required String topicId,
    required String topicName,
    required int grade,
    String? serverRevision,
  }) async {
    records.add({
      'wordId': wordId,
      'word': word,
      'topicName': topicName,
      'grade': grade,
    });
    return LearningVocabularyProgress.empty();
  }

  @override
  void resetForUserScopeChange() {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeFlashcardSessionRepository implements FlashcardSessionRepository {
  _FakeFlashcardSessionRepository({FlashcardSessionDto? activeSession})
    : session = activeSession ?? _fixture();

  final FlashcardSessionDto session;
  final List<FlashcardSessionReviewRequestDto> savedReviews = [];
  int submitCalls = 0;
  bool _completed = false;

  @override
  bool get isAvailable => true;

  @override
  void resetForUserScopeChange() {}

  @override
  Future<FlashcardSessionDto> createSession({required String topicId, required FlashcardSessionMode mode, int limit = 10, String scope = 'SHARED'}) async => session;

  @override
  Future<FlashcardSessionDto?> resumeActiveSession() async => _completed
      ? _fixture(status: FlashcardSessionStatus.completed, result: _result())
      : session;

  @override
  Future<FlashcardSessionDto> getSession(String sessionId) async =>
      _completed ? _fixture(status: FlashcardSessionStatus.completed, result: _result()) : session;

  @override
  Future<void> saveReview({required String sessionId, required FlashcardSessionReviewRequestDto review}) async {
    savedReviews.add(review);
  }

  @override
  Future<SubmitFlashcardSessionRequestDto?> getPendingSubmitRequest(String sessionId) async => null;

  @override
  Future<FlashcardSessionResultDto> submitSession({required String sessionId, required List<FlashcardSessionReviewRequestDto> reviews, required List<FlashcardSessionAnswerRequestDto> answers}) async {
    submitCalls++;
    _completed = true;
    return _result();
  }

  @override
  Future<FlashcardSessionResultDto> retryPendingSubmit({required String sessionId, required SubmitFlashcardSessionRequestDto request}) async => _result(operationId: request.operationId);

  @override
  Future<void> cancelSession(String sessionId) async {}

  @override
  Future<void> acknowledgeCompletedSession(String sessionId) async {}
}

FlashcardSessionDto _fixture({
  FlashcardSessionStatus status = FlashcardSessionStatus.inProgress,
  FlashcardSessionResultDto? result,
  String topicId = '00000000-0000-4000-8000-000000000100',
  String scope = 'SHARED',
  FlashcardSessionMode mode = FlashcardSessionMode.newWords,
}) {
  final words = List.generate(2, (index) => LearningVocabularyDto(
    vocabularyId: _uuid(index + 1),
    topicId: topicId,
    word: 'word-$index',
    phonetic: '/word/',
    definition: 'meaning-$index',
    example: '',
    audioUrl: '',
    imageUrl: '',
  ));
  final questions = List.generate(2, (index) => FlashcardSessionQuestionDto(
    questionId: _uuid(index + 201),
    vocabularyId: _uuid(index + 1),
    prompt: 'Question $index',
    direction: FlashcardQuizDirection.meaningConfirmation,
    options: const [
      FlashcardSessionOptionDto(code: 'A', text: 'Yes'),
      FlashcardSessionOptionDto(code: 'B', text: 'No'),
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

FlashcardSessionResultDto _result({String operationId = '00000000-0000-4000-8000-000000000999'}) =>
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
