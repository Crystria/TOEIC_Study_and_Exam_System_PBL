import 'learning_dtos.dart';

/// Flashcard Session has a separate contract from the legacy five-item
/// Vocabulary Session used by Quick Quiz.
enum FlashcardSessionMode {
  newWords('NEW'),
  review('REVIEW');

  const FlashcardSessionMode(this.apiValue);
  final String apiValue;

  static FlashcardSessionMode fromApiValue(String value) => switch (value) {
    'NEW' => FlashcardSessionMode.newWords,
    'REVIEW' => FlashcardSessionMode.review,
    _ => throw FormatException('Unsupported Flashcard Session mode: $value.'),
  };
}

enum FlashcardSessionStatus {
  inProgress('IN_PROGRESS'),
  completed('COMPLETED'),
  canceled('CANCELED'),
  expired('EXPIRED');

  const FlashcardSessionStatus(this.apiValue);
  final String apiValue;

  static FlashcardSessionStatus fromApiValue(String value) => switch (value) {
    'IN_PROGRESS' => FlashcardSessionStatus.inProgress,
    'COMPLETED' => FlashcardSessionStatus.completed,
    'CANCELED' => FlashcardSessionStatus.canceled,
    'EXPIRED' => FlashcardSessionStatus.expired,
    _ => throw FormatException('Unsupported Flashcard Session status: $value.'),
  };
}

enum FlashcardQuizDirection {
  meaningConfirmation('MEANING_CONFIRMATION'),
  wordToMeaning('WORD_TO_MEANING');

  const FlashcardQuizDirection(this.apiValue);
  final String apiValue;

  static FlashcardQuizDirection fromApiValue(String value) => switch (value) {
    'MEANING_CONFIRMATION' => FlashcardQuizDirection.meaningConfirmation,
    'WORD_TO_MEANING' => FlashcardQuizDirection.wordToMeaning,
    _ => throw FormatException('Unsupported Flashcard quiz direction: $value.'),
  };
}

DateTime _sessionTimestamp(Object? value, String field) {
  if (value is! String || value.trim().isEmpty) {
    throw FormatException('$field must be a timestamp string.');
  }
  final parsed = DateTime.tryParse(value);
  if (parsed == null) throw FormatException('$field is invalid.');
  return parsed.toLocal();
}

List<Object?> _optionalObjectList(Map<String, dynamic> json, String key) {
  final value = json[key];
  if (value == null) return const <Object?>[];
  if (value is! List) throw FormatException('$key must be a list.');
  return List<Object?>.from(value);
}

bool _uniqueIds(Iterable<String> ids) {
  final values = ids.toList(growable: false);
  return values.toSet().length == values.length;
}

class FlashcardSessionOptionDto {
  const FlashcardSessionOptionDto({required this.code, required this.text});

  final String code;
  final String text;

  factory FlashcardSessionOptionDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Flashcard quiz option');
    final code = learningRequiredString(json, 'code');
    if (!const {'A', 'B', 'C', 'D'}.contains(code)) {
      throw FormatException('Invalid Flashcard quiz option code: $code.');
    }
    return FlashcardSessionOptionDto(
      code: code,
      text: learningRequiredString(json, 'text'),
    );
  }
}

class FlashcardSessionQuestionDto {
  const FlashcardSessionQuestionDto({
    required this.questionId,
    required this.vocabularyId,
    required this.prompt,
    required this.direction,
    required this.options,
  });

  final String questionId;
  final String vocabularyId;
  final String prompt;
  final FlashcardQuizDirection direction;
  final List<FlashcardSessionOptionDto> options;

  factory FlashcardSessionQuestionDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Flashcard quiz question');
    final rawOptions = _optionalObjectList(json, 'options');
    if (rawOptions.length < 2 || rawOptions.length > 4) {
      throw const FormatException('Quiz options must contain 2 to 4 items.');
    }
    final options = rawOptions
        .map(FlashcardSessionOptionDto.fromObject)
        .toList(growable: false);
    final codes = options.map((item) => item.code).toList(growable: false);
    if (!_uniqueIds(codes)) {
      throw const FormatException('Quiz option codes must be unique.');
    }
    return FlashcardSessionQuestionDto(
      questionId: learningRequiredString(json, 'questionId'),
      vocabularyId: learningRequiredString(json, 'vocabularyId'),
      prompt: learningRequiredString(json, 'prompt'),
      direction: FlashcardQuizDirection.fromApiValue(
        learningRequiredString(json, 'direction'),
      ),
      options: List.unmodifiable(options),
    );
  }
}

class FlashcardSessionReviewDto {
  const FlashcardSessionReviewDto({
    required this.vocabularyId,
    required this.quality,
  });

  final String vocabularyId;
  final int quality;

  factory FlashcardSessionReviewDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Flashcard Session review');
    final quality = learningRequiredInt(json['quality'], 'quality');
    if (!const {1, 3, 5}.contains(quality)) {
      throw FormatException('Unsupported Flashcard review quality: $quality.');
    }
    return FlashcardSessionReviewDto(
      vocabularyId: learningRequiredString(json, 'vocabularyId'),
      quality: quality,
    );
  }
}

class FlashcardSessionAnswerResultDto {
  const FlashcardSessionAnswerResultDto({
    required this.questionId,
    required this.selectedOption,
    required this.correctOption,
    required this.isCorrect,
  });

  final String questionId;
  final String selectedOption;
  final String correctOption;
  final bool isCorrect;

  factory FlashcardSessionAnswerResultDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Flashcard Session answer');
    String option(String key) {
      final code = learningRequiredString(json, key);
      if (!const {'A', 'B', 'C', 'D'}.contains(code)) {
        throw FormatException('Invalid answer option: $code.');
      }
      return code;
    }

    final isCorrect = json['isCorrect'];
    if (isCorrect is! bool) {
      throw const FormatException('isCorrect must be a boolean.');
    }
    return FlashcardSessionAnswerResultDto(
      questionId: learningRequiredString(json, 'questionId'),
      selectedOption: option('selectedOption'),
      correctOption: option('correctOption'),
      isCorrect: isCorrect,
    );
  }
}

class FlashcardSessionResultDto {
  const FlashcardSessionResultDto({
    required this.sessionId,
    required this.operationId,
    required this.quizScore,
    required this.quizTotal,
    required this.completedAt,
    required this.answers,
  });

  final String sessionId;
  final String operationId;
  final int quizScore;
  final int quizTotal;
  final DateTime completedAt;
  final List<FlashcardSessionAnswerResultDto> answers;

  factory FlashcardSessionResultDto.fromObject(
    Object? value, {
    String? expectedSessionId,
  }) {
    final json = learningJsonMap(value, context: 'Flashcard Session result');
    if (learningRequiredString(json, 'status') != 'COMPLETED') {
      throw const FormatException(
        'Flashcard Session result must be COMPLETED.',
      );
    }
    final sessionId = learningRequiredString(json, 'sessionId');
    if (expectedSessionId != null && sessionId != expectedSessionId) {
      throw const FormatException('Flashcard Session result ID mismatch.');
    }
    final score = learningRequiredInt(json['quizScore'], 'quizScore');
    final total = learningRequiredInt(json['quizTotal'], 'quizTotal');
    if (total < 1 || total > 50 || score < 0 || score > total) {
      throw const FormatException('Flashcard Session result score is invalid.');
    }
    final answers = _optionalObjectList(
      json,
      'answers',
    ).map(FlashcardSessionAnswerResultDto.fromObject).toList(growable: false);
    if (answers.length != total ||
        !_uniqueIds(answers.map((item) => item.questionId)) ||
        answers.where((item) => item.isCorrect).length != score) {
      throw const FormatException(
        'Flashcard Session answers do not match score.',
      );
    }
    return FlashcardSessionResultDto(
      sessionId: sessionId,
      operationId: learningRequiredString(json, 'operationId'),
      quizScore: score,
      quizTotal: total,
      completedAt: _sessionTimestamp(json['completedAt'], 'completedAt'),
      answers: List.unmodifiable(answers),
    );
  }
}

class FlashcardSessionDto {
  const FlashcardSessionDto({
    required this.sessionId,
    required this.topicId,
    required this.scope,
    required this.mode,
    required this.status,
    required this.startedAt,
    required this.expiresAt,
    required this.vocabularies,
    required this.quiz,
    required this.reviews,
    this.result,
  });

  final String sessionId;
  final String topicId;
  final String scope;
  final FlashcardSessionMode mode;
  final FlashcardSessionStatus status;
  final DateTime startedAt;
  final DateTime expiresAt;
  final List<LearningVocabularyDto> vocabularies;
  final List<FlashcardSessionQuestionDto> quiz;
  final List<FlashcardSessionReviewDto> reviews;
  final FlashcardSessionResultDto? result;

  factory FlashcardSessionDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Flashcard Session');
    final scope = learningRequiredString(json, 'scope');
    if (!const {'SHARED', 'PERSONAL'}.contains(scope)) {
      throw FormatException('Unsupported Flashcard Session scope: $scope.');
    }
    final vocabularies = _optionalObjectList(
      json,
      'vocabularies',
    ).map(LearningVocabularyDto.fromObject).toList(growable: false);
    final quiz = _optionalObjectList(
      json,
      'quiz',
    ).map(FlashcardSessionQuestionDto.fromObject).toList(growable: false);
    final reviews = _optionalObjectList(
      json,
      'reviews',
    ).map(FlashcardSessionReviewDto.fromObject).toList(growable: false);
    final status = FlashcardSessionStatus.fromApiValue(
      learningRequiredString(json, 'status'),
    );
    if (status == FlashcardSessionStatus.inProgress) {
      if (vocabularies.isEmpty ||
          vocabularies.length > 50 ||
          quiz.length != vocabularies.length ||
          !_uniqueIds(vocabularies.map((item) => item.vocabularyId)) ||
          !_uniqueIds(quiz.map((item) => item.questionId)) ||
          !_uniqueIds(quiz.map((item) => item.vocabularyId)) ||
          !_uniqueIds(reviews.map((item) => item.vocabularyId))) {
        throw const FormatException(
          'Flashcard Session content is inconsistent.',
        );
      }
      final vocabularyIds = vocabularies
          .map((item) => item.vocabularyId)
          .toSet();
      if (quiz.any((item) => !vocabularyIds.contains(item.vocabularyId)) ||
          reviews.any((item) => !vocabularyIds.contains(item.vocabularyId))) {
        throw const FormatException(
          'Flashcard Session references unknown vocabulary.',
        );
      }
    }
    final result = json['result'] == null
        ? null
        : FlashcardSessionResultDto.fromObject(
            json['result'],
            expectedSessionId: learningRequiredString(json, 'sessionId'),
          );
    if (status == FlashcardSessionStatus.completed && result == null) {
      throw const FormatException('Completed Flashcard Session has no result.');
    }
    return FlashcardSessionDto(
      sessionId: learningRequiredString(json, 'sessionId'),
      topicId: learningRequiredString(json, 'topicId'),
      scope: scope,
      mode: FlashcardSessionMode.fromApiValue(
        learningRequiredString(json, 'mode'),
      ),
      status: status,
      startedAt: _sessionTimestamp(json['startedAt'], 'startedAt'),
      expiresAt: _sessionTimestamp(json['expiresAt'], 'expiresAt'),
      vocabularies: List.unmodifiable(vocabularies),
      quiz: List.unmodifiable(quiz),
      reviews: List.unmodifiable(reviews),
      result: result,
    );
  }
}
