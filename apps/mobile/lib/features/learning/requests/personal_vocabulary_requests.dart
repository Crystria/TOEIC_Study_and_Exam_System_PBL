class PersonalVocabularyQueryDto {
  const PersonalVocabularyQueryDto({
    this.page = 1,
    this.size = 50,
    this.keyword,
    this.topicId,
  });

  final int page;
  final int size;
  final String? keyword;
  final String? topicId;

  Map<String, dynamic> toQueryParameters() {
    if (page < 1 || size < 1 || size > 50) {
      throw ArgumentError(
        'Personal vocabulary page must be >= 1 and size must be 1–50.',
      );
    }
    if (topicId != null && topicId!.trim().isNotEmpty) {
      _requireUuid(topicId!, 'topicId');
    }
    return {
      'page': page,
      'size': size,
      if (keyword != null && keyword!.trim().isNotEmpty)
        'keyword': keyword!.trim(),
      if (topicId != null && topicId!.trim().isNotEmpty)
        'topicId': topicId!.trim(),
    };
  }
}

final RegExp _uuidPattern = RegExp(
  r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$',
);

void _requireUuid(String value, String field) {
  if (!_uuidPattern.hasMatch(value.trim()))
    throw ArgumentError.value(value, field, 'A valid UUID is required.');
}

void _required(String value, String field, int maximum) {
  if (value.trim().isEmpty || value.trim().length > maximum) {
    throw ArgumentError.value(
      value,
      field,
      'Must contain 1 to $maximum non-whitespace characters.',
    );
  }
}

void _optional(String? value, String field, int maximum) {
  if (value != null &&
      (value.trim().isEmpty || value.trim().length > maximum)) {
    throw ArgumentError.value(
      value,
      field,
      'Must be null or contain 1 to $maximum characters.',
    );
  }
}

class CreatePersonalVocabularyTopicRequestDto {
  CreatePersonalVocabularyTopicRequestDto({required this.topicName}) {
    _required(topicName, 'topicName', 255);
  }
  final String topicName;
  Map<String, dynamic> toJson() => {'topicName': topicName.trim()};
}

class UpdatePersonalVocabularyTopicRequestDto {
  UpdatePersonalVocabularyTopicRequestDto({required this.topicName}) {
    _required(topicName, 'topicName', 255);
  }
  final String topicName;
  Map<String, dynamic> toJson() => {'topicName': topicName.trim()};
}

class CreatePersonalVocabularyWordRequestDto {
  CreatePersonalVocabularyWordRequestDto({
    required this.topicId,
    required this.word,
    required this.definition,
    this.phonetic,
    this.example,
  }) {
    _requireUuid(topicId, 'topicId');
    _required(word, 'word', 255);
    _required(definition, 'definition', 10000);
    _optional(phonetic, 'phonetic', 255);
    _optional(example, 'example', 10000);
  }
  final String topicId;
  final String word;
  final String definition;
  final String? phonetic;
  final String? example;
  Map<String, dynamic> toJson() => {
    'topicId': topicId.trim(),
    'word': word.trim(),
    'definition': definition.trim(),
    if (phonetic != null) 'phonetic': phonetic!.trim(),
    if (example != null) 'example': example!.trim(),
  };
}

class UpdatePersonalVocabularyWordRequestDto {
  UpdatePersonalVocabularyWordRequestDto({
    this.topicId,
    this.word,
    this.definition,
    this.phonetic,
    this.example,
    this.includePhonetic = false,
    this.includeExample = false,
  }) {
    if (topicId == null &&
        word == null &&
        definition == null &&
        !includePhonetic &&
        !includeExample) {
      throw ArgumentError('Personal vocabulary update cannot be empty.');
    }
    if (topicId != null) _requireUuid(topicId!, 'topicId');
    if (word != null) _required(word!, 'word', 255);
    if (definition != null) _required(definition!, 'definition', 10000);
    _optional(phonetic, 'phonetic', 255);
    _optional(example, 'example', 10000);
  }
  final String? topicId;
  final String? word;
  final String? definition;
  final String? phonetic;
  final String? example;
  final bool includePhonetic;
  final bool includeExample;
  Map<String, dynamic> toJson() => {
    if (topicId != null) 'topicId': topicId!.trim(),
    if (word != null) 'word': word!.trim(),
    if (definition != null) 'definition': definition!.trim(),
    if (includePhonetic) 'phonetic': phonetic?.trim(),
    if (includeExample) 'example': example?.trim(),
  };
}
