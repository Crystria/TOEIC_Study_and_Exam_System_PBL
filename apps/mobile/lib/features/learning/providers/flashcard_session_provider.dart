import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../core/errors/app_exception.dart';
import '../models/flashcard_session_dtos.dart';
import '../models/learning_dtos.dart';
import '../requests/flashcard_session_requests.dart';
import '../repositories/flashcard_session_repository.dart';
import '../repositories/learning_local_state_repository.dart';

/// UI state machine for the Web-aligned, variable-length Flashcard Session.
enum FlashcardSessionUiStatus {
  idle,
  loading,
  flashcards,
  quiz,
  submitting,
  completed,
  noEligibleCards,
  unavailable,
  error,
}

class FlashcardSessionProvider extends ChangeNotifier {
  FlashcardSessionProvider({
    required FlashcardSessionRepository repository,
    LearningLocalStateRepository? localStateRepository,
    Future<void> Function()? onLocalProgressPersisted,
  }) : _repository = repository,
       _localStateRepository = localStateRepository,
       _onLocalProgressPersisted = onLocalProgressPersisted;

  final FlashcardSessionRepository _repository;
  final LearningLocalStateRepository? _localStateRepository;
  final Future<void> Function()? _onLocalProgressPersisted;
  int _scopeRevision = 0;
  Future<void> _reviewQueue = Future<void>.value();

  FlashcardSessionUiStatus status = FlashcardSessionUiStatus.idle;
  String? sessionId;
  String? topicId;
  String topicName = '';
  FlashcardSessionMode? mode;
  String scope = 'SHARED';
  int limit = 10;
  String? requestedTopicId;
  FlashcardSessionMode? requestedMode;
  String requestedScope = 'SHARED';
  int requestedLimit = 10;
  bool resumedExistingSession = false;
  String? message;
  List<LearningVocabularyDto> cards = const [];
  List<FlashcardSessionQuestionDto> questions = const [];
  FlashcardSessionResultDto? result;
  int cardIndex = 0;
  int questionIndex = 0;
  bool isSavingReview = false;
  final Map<String, int> _reviews = <String, int>{};
  final Map<String, String> _answers = <String, String>{};

  bool get resumedWithDifferentContext => resumedExistingSession &&
      (topicId != requestedTopicId ||
          mode != requestedMode ||
          scope != requestedScope);

  int get ratedCount => _reviews.length;
  int get answeredCount => _answers.length;
  bool get canEnterQuiz => cards.isNotEmpty && ratedCount == cards.length;
  bool get canSubmit => questions.isNotEmpty &&
      answeredCount == questions.length && ratedCount == cards.length;
  bool get isLastCard => cards.isNotEmpty && cardIndex == cards.length - 1;
  bool get isLastQuestion => questions.isNotEmpty && questionIndex == questions.length - 1;
  LearningVocabularyDto? get currentCard =>
      cards.isEmpty ? null : cards[cardIndex];
  FlashcardSessionQuestionDto? get currentQuestion =>
      questions.isEmpty ? null : questions[questionIndex];

  int? qualityFor(String vocabularyId) => _reviews[vocabularyId];
  String? answerFor(String questionId) => _answers[questionId];

  Future<void> startSession({
    required String topicId,
    required FlashcardSessionMode mode,
    int limit = 10,
    String scope = 'SHARED',
    String topicName = '',
  }) async {
    if (limit < 1 || limit > 50) throw ArgumentError.value(limit, 'limit');
    final revision = ++_scopeRevision;
    _clearState();
    requestedTopicId = topicId;
    requestedMode = mode;
    requestedScope = scope;
    requestedLimit = limit;
    this.topicId = topicId;
    this.topicName = topicName;
    this.mode = mode;
    this.scope = scope;
    this.limit = limit;

    if (!_repository.isAvailable) {
      status = FlashcardSessionUiStatus.unavailable;
      message = 'Flashcard Session cần Learning API từ Backend và không khả dụng trong chế độ Test Data.';
      notifyListeners();
      return;
    }

    status = FlashcardSessionUiStatus.loading;
    message = null;
    notifyListeners();
    try {
      var session = await _repository.resumeActiveSession();
      if (!_isCurrent(revision)) return;
      if (session == null ||
          session.status == FlashcardSessionStatus.canceled ||
          session.status == FlashcardSessionStatus.expired) {
        session = await _repository.createSession(
          topicId: topicId,
          mode: mode,
          limit: limit,
          scope: scope,
        );
        if (!_isCurrent(revision)) return;
      } else {
        // A user may have one active transaction only. Resume that transaction
        // and surface its true topic/scope/mode instead of presenting it as the
        // configuration just selected in the start dialog.
        resumedExistingSession = true;
        if (session.topicId != topicId) this.topicName = '';
      }
      await _applySession(session, revision);
    } catch (error) {
      if (!_isCurrent(revision)) return;
      _setFailure(error);
    }
  }

  Future<void> retry() async {
    final revision = _scopeRevision;
    final currentSessionId = sessionId;
    if (currentSessionId != null) {
      status = FlashcardSessionUiStatus.loading;
      message = null;
      notifyListeners();
      try {
        final session = await _repository.getSession(currentSessionId);
        if (!_isCurrent(revision)) return;
        if (session.status == FlashcardSessionStatus.canceled ||
            session.status == FlashcardSessionStatus.expired) {
          final retryTopicId = topicId;
          final retryTopicName = topicName;
          final retryMode = mode;
          final retryScope = scope;
          final retryLimit = limit;
          if (retryTopicId == null || retryMode == null) {
            _setMessage('Không thể tạo lại Session vì thiếu thông tin chủ đề.');
            return;
          }
          await startSession(
            topicId: retryTopicId,
            mode: retryMode,
            limit: retryLimit,
            scope: retryScope,
            topicName: retryTopicName,
          );
          return;
        }
        await _applySession(session, revision);
      } catch (error) {
        if (!_isCurrent(revision)) return;
        _setFailure(error);
      }
      return;
    }
    final currentTopicId = topicId;
    final currentMode = mode;
    if (currentTopicId == null || currentMode == null) {
      _setMessage('Thiếu chủ đề hoặc chế độ Flashcard Session.');
      return;
    }
    await startSession(
      topicId: currentTopicId,
      mode: currentMode,
      limit: limit,
      scope: scope,
      topicName: topicName,
    );
  }

  Future<void> _applySession(FlashcardSessionDto session, int revision) async {
    if (!_isCurrent(revision)) return;
    sessionId = session.sessionId;
    topicId = session.topicId;
    mode = session.mode;
    scope = session.scope;
    if (session.status == FlashcardSessionStatus.completed) {
      final completed = session.result;
      if (completed == null) throw const FormatException('Completed Flashcard Session is missing its result.');
      cards = List.unmodifiable(session.vocabularies);
      questions = List.unmodifiable(session.quiz);
      result = completed;
      status = FlashcardSessionUiStatus.completed;
      message = null;
      notifyListeners();
      return;
    }
    if (session.status != FlashcardSessionStatus.inProgress) {
      throw StateError('Flashcard Session is no longer active.');
    }
    if (session.vocabularies.isEmpty || session.quiz.length != session.vocabularies.length) {
      throw const FormatException('Flashcard Session is missing card or quiz snapshots.');
    }
    final vocabularyIds = session.vocabularies.map((item) => item.vocabularyId).toSet();
    if (session.quiz.any((question) => !vocabularyIds.contains(question.vocabularyId))) {
      throw const FormatException('Flashcard quiz does not match vocabulary snapshots.');
    }

    cards = List.unmodifiable(session.vocabularies);
    questions = List.unmodifiable(session.quiz);
    _reviews
      ..clear()
      ..addEntries(session.reviews.map((item) => MapEntry(item.vocabularyId, item.quality)));
    _answers.clear(); // Quiz answers have no draft API and are not persisted by Backend.
    result = null;
    cardIndex = _firstUnratedIndex();
    questionIndex = 0;
    message = null;

    final pending = await _repository.getPendingSubmitRequest(session.sessionId);
    if (!_isCurrent(revision)) return;
    if (pending != null) {
      status = FlashcardSessionUiStatus.submitting;
      notifyListeners();
      try {
        final completed = await _repository.retryPendingSubmit(
          sessionId: session.sessionId,
          request: pending,
        );
        if (!_isCurrent(revision)) return;
        result = completed;
        status = FlashcardSessionUiStatus.completed;
        message = null;
        notifyListeners();
      } catch (error) {
        if (!_isCurrent(revision)) return;
        _setFailure(error);
      }
      return;
    }

    status = canEnterQuiz
        ? FlashcardSessionUiStatus.quiz
        : FlashcardSessionUiStatus.flashcards;
    notifyListeners();
  }

  Future<void> _recordLocalDailyGoal(
    LearningVocabularyDto card,
    int quality,
  ) async {
    final local = _localStateRepository;
    if (local == null) return;
    try {
      await local.recordStudiedVocabulary(
        wordId: card.vocabularyId,
        word: card.word,
        phonetic: card.phonetic,
        definition: card.definition,
        example: card.example,
        audioUrl: card.audioUrl,
        topicId: card.topicId,
        topicName: topicName,
        grade: quality,
      );
      await _onLocalProgressPersisted?.call();
    } catch (_) {
      // Backend has committed the review; local goal tracking is best-effort.
    }
  }

  Future<void> rateCurrentCard(int quality) {
    if (status != FlashcardSessionUiStatus.flashcards || isSavingReview ||
        !const {1, 3, 5}.contains(quality)) {
      return Future<void>.value();
    }
    final card = currentCard;
    final activeSessionId = sessionId;
    if (card == null || activeSessionId == null || _reviews.containsKey(card.vocabularyId)) {
      return Future<void>.value();
    }
    final revision = _scopeRevision;
    isSavingReview = true;
    message = null;
    notifyListeners();

    final completer = Completer<void>();
    _reviewQueue = _reviewQueue.then((_) async {
      try {
        await _repository.saveReview(
          sessionId: activeSessionId,
          review: FlashcardSessionReviewRequestDto(
            vocabularyId: card.vocabularyId,
            quality: quality,
          ),
        );
        if (_isCurrent(revision)) {
          _reviews[card.vocabularyId] = quality;
          message = null;
          await _recordLocalDailyGoal(card, quality);
        }
        completer.complete();
      } catch (error, stackTrace) {
        if (_isCurrent(revision)) message = _messageFor(error);
        completer.completeError(error, stackTrace);
      } finally {
        if (_isCurrent(revision)) {
          isSavingReview = false;
          notifyListeners();
        }
      }
    });
    return completer.future;
  }

  void goToNextCard() {
    if (status != FlashcardSessionUiStatus.flashcards || isSavingReview) return;
    final current = currentCard;
    if (current == null || !_reviews.containsKey(current.vocabularyId)) return;
    if (cardIndex < cards.length - 1) {
      cardIndex++;
      notifyListeners();
      return;
    }
    if (canEnterQuiz) {
      status = FlashcardSessionUiStatus.quiz;
      questionIndex = 0;
      notifyListeners();
    }
  }

  void selectAnswer(String optionCode) {
    if (status != FlashcardSessionUiStatus.quiz) return;
    final question = currentQuestion;
    if (question == null || !question.options.any((item) => item.code == optionCode)) return;
    _answers[question.questionId] = optionCode;
    notifyListeners();
  }

  void goToPreviousQuestion() {
    if (status != FlashcardSessionUiStatus.quiz || questionIndex <= 0) return;
    questionIndex--;
    notifyListeners();
  }

  void goToNextQuestion() {
    if (status != FlashcardSessionUiStatus.quiz || isLastQuestion) return;
    final current = currentQuestion;
    if (current == null || !_answers.containsKey(current.questionId)) return;
    questionIndex++;
    notifyListeners();
  }

  Future<void> submitQuiz() async {
    if (!canSubmit || status != FlashcardSessionUiStatus.quiz || sessionId == null) return;
    final revision = _scopeRevision;
    final reviews = cards.map((card) {
      final quality = _reviews[card.vocabularyId];
      if (quality == null) throw StateError('A Flashcard review is missing.');
      return FlashcardSessionReviewRequestDto(vocabularyId: card.vocabularyId, quality: quality);
    }).toList(growable: false);
    final answers = questions.map((question) {
      final selected = _answers[question.questionId];
      if (selected == null) throw StateError('A quiz answer is missing.');
      return FlashcardSessionAnswerRequestDto(questionId: question.questionId, selectedOption: selected);
    }).toList(growable: false);
    status = FlashcardSessionUiStatus.submitting;
    message = null;
    notifyListeners();
    try {
      final completed = await _repository.submitSession(
        sessionId: sessionId!,
        reviews: reviews,
        answers: answers,
      );
      if (!_isCurrent(revision)) return;
      result = completed;
      status = FlashcardSessionUiStatus.completed;
      notifyListeners();
    } catch (error) {
      if (!_isCurrent(revision)) return;
      _setFailure(error);
    }
  }

  Future<void> acknowledgeCompletedSession() async {
    final activeSessionId = sessionId;
    if (activeSessionId == null || status != FlashcardSessionUiStatus.completed) return;
    await _repository.acknowledgeCompletedSession(activeSessionId);
    resetForUserScopeChange();
  }

  void resetForUserScopeChange() {
    _scopeRevision++;
    _clearState();
    status = FlashcardSessionUiStatus.idle;
    topicId = null;
    topicName = '';
    mode = null;
    scope = 'SHARED';
    limit = 10;
    requestedTopicId = null;
    requestedMode = null;
    requestedScope = 'SHARED';
    requestedLimit = 10;
    resumedExistingSession = false;
    notifyListeners();
  }

  int _firstUnratedIndex() {
    final index = cards.indexWhere((card) => !_reviews.containsKey(card.vocabularyId));
    return index < 0 ? 0 : index;
  }

  bool _isCurrent(int revision) => revision == _scopeRevision;

  void _setFailure(Object error) {
    if (error is AppException && error.code == 'NO_ELIGIBLE_FLASHCARDS') {
      status = FlashcardSessionUiStatus.noEligibleCards;
      message = 'Không có từ vựng phù hợp trong chủ đề với chế độ học đã chọn.';
    } else {
      status = FlashcardSessionUiStatus.error;
      message = _messageFor(error);
    }
    notifyListeners();
  }

  String _messageFor(Object error) {
    if (error is AppException) return error.message;
    if (error is UnsupportedError) return error.message.toString();
    if (error is StateError) return error.message;
    return 'Không thể xử lý Flashcard Session. Vui lòng thử lại.';
  }

  void _setMessage(String value) {
    message = value;
    status = FlashcardSessionUiStatus.error;
    notifyListeners();
  }

  void _clearState() {
    sessionId = null;
    cards = const [];
    questions = const [];
    result = null;
    cardIndex = 0;
    questionIndex = 0;
    isSavingReview = false;
    message = null;
    resumedExistingSession = false;
    _reviews.clear();
    _answers.clear();
  }
}
