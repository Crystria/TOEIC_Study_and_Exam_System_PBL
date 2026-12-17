import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/endpoints.dart';
import '../models/flashcard_session_dtos.dart';
import '../requests/flashcard_session_requests.dart';

/// HTTP adapter for the Web-aligned Flashcard Session API.
class FlashcardSessionApiService {
  FlashcardSessionApiService({required ApiClient client}) : _client = client;

  final ApiClient _client;

  Future<FlashcardSessionDto> createSession({
    required CreateFlashcardSessionRequestDto request,
    required String idempotencyKey,
  }) async {
    final key = idempotencyKey.trim();
    if (key.isEmpty)
      throw ArgumentError.value(idempotencyKey, 'idempotencyKey');
    final response = await _client.post<Object?>(
      Endpoints.learning.createFlashcardSession,
      data: request.toJson(),
      options: Options(headers: <String, Object>{'Idempotency-Key': key}),
    );
    final session = FlashcardSessionDto.fromObject(response.data);
    if (session.topicId != request.topicId ||
        session.scope != request.scope ||
        session.mode != request.mode ||
        session.vocabularies.length > request.limit) {
      throw const FormatException(
        'Created Flashcard Session does not match its request.',
      );
    }
    return session;
  }

  Future<FlashcardSessionDto> getSession(String sessionId) async {
    final response = await _client.get<Object?>(
      Endpoints.learning.flashcardSession(sessionId),
    );
    final session = FlashcardSessionDto.fromObject(response.data);
    if (session.sessionId != sessionId) {
      throw const FormatException('Flashcard Session response ID mismatch.');
    }
    return session;
  }

  Future<void> saveReviews({
    required String sessionId,
    required SaveFlashcardSessionReviewsRequestDto request,
  }) async {
    await _client.post<Object?>(
      Endpoints.learning.reviewFlashcardSession(sessionId),
      data: request.toJson(),
    );
  }

  Future<FlashcardSessionResultDto> submitSession({
    required String sessionId,
    required SubmitFlashcardSessionRequestDto request,
  }) async {
    final response = await _client.post<Object?>(
      Endpoints.learning.submitFlashcardSession(sessionId),
      data: request.toJson(),
    );
    return FlashcardSessionResultDto.fromObject(
      response.data,
      expectedSessionId: sessionId,
    );
  }

  Future<void> cancelSession(String sessionId) async {
    await _client.post<Object?>(
      Endpoints.learning.cancelFlashcardSession(sessionId),
    );
  }
}
