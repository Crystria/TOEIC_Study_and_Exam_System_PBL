import 'learning_dtos.dart';
import 'personal_vocabulary_models.dart';

DateTime? _optionalTimestamp(Map<String, dynamic> json, String key) {
  final value = json[key];
  if (value == null) return null;
  if (value is! String)
    throw FormatException('$key must be a timestamp string.');
  final parsed = DateTime.tryParse(value);
  if (parsed == null) throw FormatException('$key is invalid.');
  return parsed.toLocal();
}

String? _optionalString(Map<String, dynamic> json, String key) {
  final value = json[key];
  if (value == null) return null;
  if (value is! String) throw FormatException('$key must be a string.');
  return value;
}

class PersonalVocabularyTopicDto {
  const PersonalVocabularyTopicDto({
    required this.topicId,
    required this.topicName,
    required this.vocabularyCount,
    this.createdAt,
    this.updatedAt,
  });

  final String topicId;
  final String topicName;
  final int vocabularyCount;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  factory PersonalVocabularyTopicDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Personal vocabulary topic');
    final count = json['vocabularyCount'];
    if (count is! int || count < 0) {
      throw const FormatException(
        'vocabularyCount must be a nonnegative integer.',
      );
    }
    return PersonalVocabularyTopicDto(
      topicId: learningRequiredString(json, 'topicId'),
      topicName: learningRequiredString(json, 'topicName'),
      vocabularyCount: count,
      createdAt: _optionalTimestamp(json, 'createdAt'),
      updatedAt: _optionalTimestamp(json, 'updatedAt'),
    );
  }

  PersonalVocabularyTopic toModel() => PersonalVocabularyTopic(
    id: topicId,
    name: topicName,
    vocabularyCount: vocabularyCount,
    createdAt: createdAt,
    updatedAt: updatedAt,
  );
}

class PersonalVocabularyWordDto {
  const PersonalVocabularyWordDto({
    required this.vocabularyId,
    required this.topicId,
    required this.word,
    required this.definition,
    this.phonetic,
    this.example,
    this.createdAt,
    this.updatedAt,
  });

  final String vocabularyId;
  final String topicId;
  final String word;
  final String definition;
  final String? phonetic;
  final String? example;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  factory PersonalVocabularyWordDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Personal vocabulary word');
    return PersonalVocabularyWordDto(
      vocabularyId: learningRequiredString(json, 'vocabularyId'),
      topicId: learningRequiredString(json, 'topicId'),
      word: learningRequiredString(json, 'word'),
      definition: learningRequiredString(json, 'definition'),
      phonetic: _optionalString(json, 'phonetic'),
      example: _optionalString(json, 'example'),
      createdAt: _optionalTimestamp(json, 'createdAt'),
      updatedAt: _optionalTimestamp(json, 'updatedAt'),
    );
  }

  PersonalVocabularyWord toModel() => PersonalVocabularyWord(
    id: vocabularyId,
    topicId: topicId,
    word: word,
    definition: definition,
    phonetic: phonetic,
    example: example,
    createdAt: createdAt,
    updatedAt: updatedAt,
  );
}

class PersonalVocabularyPageDto<T> {
  const PersonalVocabularyPageDto({
    required this.items,
    required this.total,
    required this.page,
    required this.size,
    required this.totalPages,
  });

  final List<T> items;
  final int total;
  final int page;
  final int size;
  final int totalPages;

  factory PersonalVocabularyPageDto.fromObject(
    Object? value, {
    required T Function(Object?) parseItem,
  }) {
    final json = learningJsonMap(value, context: 'Personal vocabulary page');
    final raw = json['items'];
    if (raw is! List)
      throw const FormatException('Personal vocabulary items must be a list.');
    int integer(String key, {int minimum = 0}) {
      final item = json[key];
      if (item is! int || item < minimum)
        throw FormatException('$key is invalid.');
      return item;
    }

    final page = integer('page', minimum: 1);
    final size = integer('size', minimum: 1);
    final total = integer('total');
    final totalPages = integer('totalPages');
    final expectedTotalPages = total == 0 ? 0 : (total / size).ceil();
    if (size > 50 ||
        raw.length > size ||
        totalPages != expectedTotalPages ||
        page > (totalPages == 0 ? 1 : totalPages) ||
        (total == 0 && raw.isNotEmpty)) {
      throw const FormatException(
        'Personal vocabulary pagination metadata is inconsistent.',
      );
    }
    return PersonalVocabularyPageDto<T>(
      items: List.unmodifiable(raw.map(parseItem)),
      total: total,
      page: page,
      size: size,
      totalPages: totalPages,
    );
  }
}
