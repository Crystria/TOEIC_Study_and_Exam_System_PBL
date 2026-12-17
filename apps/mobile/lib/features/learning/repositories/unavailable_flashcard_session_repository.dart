import '../models/flashcard_session_dtos.dart';
import '../requests/flashcard_session_requests.dart';
import 'flashcard_session_repository.dart';

/// Explicitly unavailable in Development Test Data mode. It never fabricates
/// content or falls back after an API failure.
class UnavailableFlashcardSessionRepository
    implements FlashcardSessionRepository {
  const UnavailableFlashcardSessionRepository();

  UnsupportedError _unsupported() => UnsupportedError(
    'Flashcard Session API is unavailable in Test Data mode. Switch to the Learning API to use this feature.',
  );

  @override
  bool get isAvailable => false;
  @override
  void resetForUserScopeChange() {}
  @override
  Future<FlashcardSessionDto> createSession({
    required String topicId,
    required FlashcardSessionMode mode,
    int limit = 10,
    String scope = 'SHARED',
  }) async => throw _unsupported();
  @override
  Future<FlashcardSessionDto?> resumeActiveSession() async => null;
  @override
  Future<FlashcardSessionDto> getSession(String sessionId) async =>
      throw _unsupported();
  @override
  Future<void> saveReview({
    required String sessionId,
    required FlashcardSessionReviewRequestDto review,
  }) async => throw _unsupported();
  @override
  Future<SubmitFlashcardSessionRequestDto?> getPendingSubmitRequest(
    String sessionId,
  ) async => null;
  @override
  Future<FlashcardSessionResultDto> submitSession({
    required String sessionId,
    required List<FlashcardSessionReviewRequestDto> reviews,
    required List<FlashcardSessionAnswerRequestDto> answers,
  }) async => throw _unsupported();
  @override
  Future<FlashcardSessionResultDto> retryPendingSubmit({
    required String sessionId,
    required SubmitFlashcardSessionRequestDto request,
  }) async => throw _unsupported();
  @override
  Future<void> cancelSession(String sessionId) async => throw _unsupported();
  @override
  Future<void> acknowledgeCompletedSession(String sessionId) async =>
      throw _unsupported();
}
