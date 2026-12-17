import '../models/flashcard_session_dtos.dart';
import '../requests/flashcard_session_requests.dart';

abstract interface class FlashcardSessionDataSource {
  Future<FlashcardSessionDto> createSession({
    required CreateFlashcardSessionRequestDto request,
    required String idempotencyKey,
  });

  Future<FlashcardSessionDto> getSession(String sessionId);

  Future<void> saveReviews({
    required String sessionId,
    required SaveFlashcardSessionReviewsRequestDto request,
  });

  Future<FlashcardSessionResultDto> submitSession({
    required String sessionId,
    required SubmitFlashcardSessionRequestDto request,
  });

  Future<void> cancelSession(String sessionId);
}
