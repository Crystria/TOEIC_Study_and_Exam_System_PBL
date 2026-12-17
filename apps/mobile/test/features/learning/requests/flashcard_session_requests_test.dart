import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/learning/models/flashcard_session_dtos.dart';
import 'package:toeic_mobile/features/learning/requests/flashcard_session_requests.dart';

void main() {
  test('serializes create body with SHARED scope and configurable limit', () {
    final request = CreateFlashcardSessionRequestDto(
      topicId: _uuid(1),
      mode: FlashcardSessionMode.review,
      limit: 23,
    );
    expect(request.toJson(), {
      'topicId': _uuid(1),
      'scope': 'SHARED',
      'mode': 'REVIEW',
      'limit': 23,
    });
  });

  test('accepts the full 1–50 limit range and rejects out of range', () {
    expect(
      () => CreateFlashcardSessionRequestDto(
        topicId: _uuid(1),
        mode: FlashcardSessionMode.newWords,
        limit: 1,
      ),
      returnsNormally,
    );
    expect(
      () => CreateFlashcardSessionRequestDto(
        topicId: _uuid(1),
        mode: FlashcardSessionMode.newWords,
        limit: 50,
      ),
      returnsNormally,
    );
    expect(
      () => CreateFlashcardSessionRequestDto(
        topicId: _uuid(1),
        mode: FlashcardSessionMode.newWords,
        limit: 0,
      ),
      throwsArgumentError,
    );
    expect(
      () => CreateFlashcardSessionRequestDto(
        topicId: _uuid(1),
        mode: FlashcardSessionMode.newWords,
        limit: 51,
      ),
      throwsArgumentError,
    );
  });

  test('serializes PERSONAL scope and rejects unknown scopes', () {
    final request = CreateFlashcardSessionRequestDto(
      topicId: _uuid(1),
      mode: FlashcardSessionMode.newWords,
      scope: 'PERSONAL',
    );
    expect(request.toJson()['scope'], 'PERSONAL');
    expect(
      () => CreateFlashcardSessionRequestDto(
        topicId: _uuid(1),
        mode: FlashcardSessionMode.newWords,
        scope: 'OTHER',
      ),
      throwsArgumentError,
    );
  });

  test('allows only the three learner-facing review quality values', () {
    for (final quality in [1, 3, 5]) {
      expect(
        () => FlashcardSessionReviewRequestDto(
          vocabularyId: _uuid(2),
          quality: quality,
        ),
        returnsNormally,
      );
    }
    expect(
      () =>
          FlashcardSessionReviewRequestDto(vocabularyId: _uuid(2), quality: 2),
      throwsArgumentError,
    );
  });
}

String _uuid(int value) =>
    '00000000-0000-4000-8000-${value.toString().padLeft(12, '0')}';
