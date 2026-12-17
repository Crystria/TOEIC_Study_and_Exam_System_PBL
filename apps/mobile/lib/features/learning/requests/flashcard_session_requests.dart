import '../models/flashcard_session_dtos.dart';

final RegExp _flashcardUuidV4 = RegExp(
  r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$',
);

void _requireFlashcardUuid(String value, String field) {
  if (!_flashcardUuidV4.hasMatch(value)) {
    throw ArgumentError.value(value, field, 'A valid UUID v4 is required.');
  }
}

class CreateFlashcardSessionRequestDto {
  CreateFlashcardSessionRequestDto({
    required this.topicId,
    required this.mode,
    this.limit = 10,
    this.scope = 'SHARED',
  }) {
    _requireFlashcardUuid(topicId, 'topicId');
    if (!const {'SHARED', 'PERSONAL'}.contains(scope)) {
      throw ArgumentError.value(
        scope,
        'scope',
        'Scope must be SHARED or PERSONAL.',
      );
    }
    if (limit < 1 || limit > 50) {
      throw ArgumentError.value(
        limit,
        'limit',
        'Limit must be between 1 and 50.',
      );
    }
  }

  final String topicId;
  final String scope;
  final FlashcardSessionMode mode;
  final int limit;

  Map<String, dynamic> toJson() => {
    'topicId': topicId,
    'scope': scope,
    'mode': mode.apiValue,
    'limit': limit,
  };
}

class FlashcardSessionReviewRequestDto {
  FlashcardSessionReviewRequestDto({
    required this.vocabularyId,
    required this.quality,
  }) {
    _requireFlashcardUuid(vocabularyId, 'vocabularyId');
    if (!const {1, 3, 5}.contains(quality)) {
      throw ArgumentError.value(
        quality,
        'quality',
        'Quality must be 1, 3 or 5.',
      );
    }
  }

  final String vocabularyId;
  final int quality;

  Map<String, dynamic> toJson() => {
    'vocabularyId': vocabularyId,
    'quality': quality,
  };
}

class FlashcardSessionAnswerRequestDto {
  FlashcardSessionAnswerRequestDto({
    required this.questionId,
    required this.selectedOption,
  }) {
    _requireFlashcardUuid(questionId, 'questionId');
    if (!const {'A', 'B', 'C', 'D'}.contains(selectedOption)) {
      throw ArgumentError.value(selectedOption, 'selectedOption');
    }
  }

  final String questionId;
  final String selectedOption;

  Map<String, dynamic> toJson() => {
    'questionId': questionId,
    'selectedOption': selectedOption,
  };
}

class SaveFlashcardSessionReviewsRequestDto {
  SaveFlashcardSessionReviewsRequestDto({
    required List<FlashcardSessionReviewRequestDto> reviews,
  }) : reviews = List.unmodifiable(reviews) {
    if (this.reviews.isEmpty || this.reviews.length > 50) {
      throw ArgumentError.value(
        reviews.length,
        'reviews',
        'Provide 1 to 50 reviews.',
      );
    }
    final ids = this.reviews.map((item) => item.vocabularyId).toSet();
    if (ids.length != this.reviews.length) {
      throw ArgumentError('Reviews cannot contain duplicate vocabulary IDs.');
    }
  }

  final List<FlashcardSessionReviewRequestDto> reviews;
  Map<String, dynamic> toJson() => {
    'reviews': reviews.map((item) => item.toJson()).toList(growable: false),
  };
}

class SubmitFlashcardSessionRequestDto {
  SubmitFlashcardSessionRequestDto({
    required this.operationId,
    required List<FlashcardSessionReviewRequestDto> reviews,
    required List<FlashcardSessionAnswerRequestDto> answers,
  }) : reviews = List.unmodifiable(reviews),
       answers = List.unmodifiable(answers) {
    _requireFlashcardUuid(operationId, 'operationId');
    if (this.reviews.isEmpty ||
        this.reviews.length > 50 ||
        this.answers.length != this.reviews.length) {
      throw ArgumentError(
        'Submit requires 1 to 50 matching reviews and answers.',
      );
    }
    if (this.reviews.map((item) => item.vocabularyId).toSet().length !=
            this.reviews.length ||
        this.answers.map((item) => item.questionId).toSet().length !=
            this.answers.length) {
      throw ArgumentError('Submit payload contains duplicate item IDs.');
    }
  }

  final String operationId;
  final List<FlashcardSessionReviewRequestDto> reviews;
  final List<FlashcardSessionAnswerRequestDto> answers;

  Map<String, dynamic> toJson() => {
    'operationId': operationId,
    'reviews': reviews.map((item) => item.toJson()).toList(growable: false),
    'answers': answers.map((item) => item.toJson()).toList(growable: false),
  };
}
