import '../../models/flashcard_session_dtos.dart';
import '../../requests/flashcard_session_requests.dart';
import '../../services/flashcard_session_api_service.dart';
import '../flashcard_session_data_source.dart';

class ApiFlashcardSessionDataSource implements FlashcardSessionDataSource {
  const ApiFlashcardSessionDataSource({
    required FlashcardSessionApiService service,
  }) : _service = service;

  final FlashcardSessionApiService _service;

  @override
  Future<FlashcardSessionDto> createSession({
    required CreateFlashcardSessionRequestDto request,
    required String idempotencyKey,
  }) =>
      _service.createSession(request: request, idempotencyKey: idempotencyKey);

  @override
  Future<FlashcardSessionDto> getSession(String sessionId) =>
      _service.getSession(sessionId);

  @override
  Future<void> saveReviews({
    required String sessionId,
    required SaveFlashcardSessionReviewsRequestDto request,
  }) => _service.saveReviews(sessionId: sessionId, request: request);

  @override
  Future<FlashcardSessionResultDto> submitSession({
    required String sessionId,
    required SubmitFlashcardSessionRequestDto request,
  }) => _service.submitSession(sessionId: sessionId, request: request);

  @override
  Future<void> cancelSession(String sessionId) =>
      _service.cancelSession(sessionId);
}
