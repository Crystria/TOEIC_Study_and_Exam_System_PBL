import '../models/flashcard_session_dtos.dart';
import '../requests/flashcard_session_requests.dart';

abstract interface class FlashcardSessionRepository {
  bool get isAvailable;

  Future<FlashcardSessionDto> createSession({
    required String topicId,
    required FlashcardSessionMode mode,
    int limit = 10,
    String scope = 'SHARED',
  });

  /// Restores an active session, or safely retries a pending create intent.
  Future<FlashcardSessionDto?> resumeActiveSession();

  Future<FlashcardSessionDto> getSession(String sessionId);

  /// Persists a single card rating on Backend before the learner advances.
  Future<void> saveReview({
    required String sessionId,
    required FlashcardSessionReviewRequestDto review,
  });

  Future<SubmitFlashcardSessionRequestDto?> getPendingSubmitRequest(
    String sessionId,
  );

  Future<FlashcardSessionResultDto> submitSession({
    required String sessionId,
    required List<FlashcardSessionReviewRequestDto> reviews,
    required List<FlashcardSessionAnswerRequestDto> answers,
  });

  /// Replays a previously journaled submit without changing operationId/body.
  Future<FlashcardSessionResultDto> retryPendingSubmit({
    required String sessionId,
    required SubmitFlashcardSessionRequestDto request,
  });

  Future<void> cancelSession(String sessionId);
  Future<void> acknowledgeCompletedSession(String sessionId);
  void resetForUserScopeChange();
}
