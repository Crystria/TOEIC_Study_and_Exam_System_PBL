import 'learning_dtos.dart';
import 'student_vocabulary_models.dart';

int _count(Object? value, String field) {
  final result = learningRequiredInt(value, field);
  if (result < 0) throw FormatException('$field must not be negative.');
  return result;
}

bool _requiredBool(Map<String, dynamic> json, String key) {
  final value = json[key];
  if (value is! bool) throw FormatException('$key must be a boolean.');
  return value;
}

String? _nullableString(Object? value, String field) {
  if (value == null) return null;
  if (value is! String) throw FormatException('$field must be a string.');
  final result = value.trim();
  return result.isEmpty ? null : result;
}

String? _mediaUrl(Object? value, String field) {
  final source = _nullableString(value, field);
  if (source == null) return null;
  final uri = Uri.tryParse(source);
  if (uri == null ||
      !const {'http', 'https'}.contains(uri.scheme.toLowerCase()) ||
      uri.host.isEmpty ||
      uri.userInfo.isNotEmpty) {
    // Match the Web contract: an unusable media URL is treated as absent.
    return null;
  }
  return source;
}

List<String>? _optionalIds(Object? value, String field) {
  if (value == null) return null;
  if (value is! List) throw FormatException('$field must be a list.');
  final ids = value
      .map((item) {
        if (item is! String || item.trim().isEmpty) {
          throw FormatException('$field contains an invalid ID.');
        }
        return item.trim();
      })
      .toList(growable: false);
  if (ids.toSet().length != ids.length) {
    throw FormatException('$field contains duplicate IDs.');
  }
  return List.unmodifiable(ids);
}

class StudentVocabularyTopicProgressDto {
  const StudentVocabularyTopicProgressDto({
    required this.total,
    required this.learned,
    required this.due,
    required this.mastered,
  });

  final int total;
  final int learned;
  final int due;
  final int mastered;

  factory StudentVocabularyTopicProgressDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Student topic progress');
    final total = _count(json['total'], 'progress.total');
    final learned = _count(json['learned'], 'progress.learned');
    final due = _count(json['due'], 'progress.due');
    final mastered = _count(json['mastered'], 'progress.mastered');
    if (learned > total || due > total || mastered > total) {
      throw const FormatException('Student topic progress exceeds total.');
    }
    return StudentVocabularyTopicProgressDto(
      total: total,
      learned: learned,
      due: due,
      mastered: mastered,
    );
  }

  StudentVocabularyTopicProgress toDomain() => StudentVocabularyTopicProgress(
    total: total,
    learned: learned,
    due: due,
    mastered: mastered,
  );
}

class StudentVocabularyTopicDto {
  const StudentVocabularyTopicDto({
    required this.topicId,
    required this.topicName,
    required this.vocabularyCount,
    required this.favorite,
    required this.progress,
  });

  final String topicId;
  final String topicName;
  final int vocabularyCount;
  final bool favorite;
  final StudentVocabularyTopicProgressDto progress;

  factory StudentVocabularyTopicDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Student vocabulary topic');
    final progress = StudentVocabularyTopicProgressDto.fromObject(
      json['progress'],
    );
    final vocabularyCount = _count(json['vocabularyCount'], 'vocabularyCount');
    if (vocabularyCount != progress.total) {
      throw const FormatException(
        'vocabularyCount does not match progress.total.',
      );
    }
    return StudentVocabularyTopicDto(
      topicId: learningRequiredString(json, 'topicId'),
      topicName: learningRequiredString(json, 'topicName'),
      vocabularyCount: vocabularyCount,
      favorite: _requiredBool(json, 'favorite'),
      progress: progress,
    );
  }

  StudentVocabularyTopic toDomain() => StudentVocabularyTopic(
    id: topicId,
    name: topicName,
    vocabularyCount: vocabularyCount,
    favorite: favorite,
    progress: progress.toDomain(),
  );
}

class StudentVocabularyTopicMembershipDto {
  const StudentVocabularyTopicMembershipDto({
    required this.topicId,
    required this.topicName,
  });

  final String topicId;
  final String topicName;

  factory StudentVocabularyTopicMembershipDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Vocabulary topic membership');
    return StudentVocabularyTopicMembershipDto(
      topicId: learningRequiredString(json, 'topicId'),
      topicName: learningRequiredString(json, 'topicName'),
    );
  }

  StudentVocabularyTopicMembership toDomain() =>
      StudentVocabularyTopicMembership(topicId: topicId, topicName: topicName);
}

class StudentVocabularyWordDto {
  const StudentVocabularyWordDto({
    required this.vocabularyId,
    required this.topicId,
    required this.topicName,
    required this.word,
    required this.phonetic,
    required this.partOfSpeech,
    required this.definition,
    required this.englishDefinition,
    required this.example,
    required this.audioUrl,
    required this.imageUrl,
    required this.favorite,
    required this.viewed,
    required this.learned,
    required this.quality,
    required this.topicIds,
    required this.topics,
  });

  final String vocabularyId;
  final String? topicId;
  final String? topicName;
  final String word;
  final String phonetic;
  final String partOfSpeech;
  final String definition;
  final String englishDefinition;
  final String example;
  final String? audioUrl;
  final String? imageUrl;
  final bool favorite;
  final bool viewed;
  final bool learned;
  final int? quality;
  final List<String>? topicIds;
  final List<StudentVocabularyTopicMembershipDto>? topics;

  factory StudentVocabularyWordDto.fromObject(
    Object? value, {
    String? expectedTopicId,
  }) {
    final json = learningJsonMap(value, context: 'Student vocabulary word');
    final rawTopicId = _nullableString(json['topicId'], 'topicId');
    final topicId = rawTopicId ?? expectedTopicId;
    if (expectedTopicId != null && topicId != expectedTopicId) {
      throw const FormatException(
        'Student vocabulary response belongs to a different topic.',
      );
    }

    final topicIds = _optionalIds(json['topicIds'], 'topicIds');
    final rawTopics = json['topics'];
    if (rawTopics != null && rawTopics is! List) {
      throw const FormatException('topics must be a list.');
    }
    final topics = rawTopics is List
        ? rawTopics
              .map(StudentVocabularyTopicMembershipDto.fromObject)
              .toList(growable: false)
        : null;
    final membershipIds = topics?.map((item) => item.topicId).toList();
    if (topicIds != null && membershipIds != null) {
      final idsMatch =
          topicIds.length == membershipIds.length &&
          topicIds.toSet().containsAll(membershipIds);
      if (!idsMatch) {
        throw const FormatException(
          'topicIds and topics contain different memberships.',
        );
      }
    }
    if (expectedTopicId != null &&
        topicIds != null &&
        !topicIds.contains(expectedTopicId)) {
      throw const FormatException(
        'The requested topic is missing from topicIds.',
      );
    }

    final rawQuality = json['quality'];
    final quality = rawQuality == null ? null : _count(rawQuality, 'quality');
    if (quality != null && quality > 5) {
      throw const FormatException('quality must be between 0 and 5.');
    }

    return StudentVocabularyWordDto(
      vocabularyId: learningRequiredString(json, 'vocabularyId'),
      topicId: topicId,
      topicName: _nullableString(json['topicName'], 'topicName'),
      word: learningRequiredString(json, 'word'),
      phonetic: learningOptionalString(json, 'phonetic'),
      partOfSpeech: learningOptionalString(json, 'partOfSpeech'),
      definition: learningRequiredString(json, 'definition'),
      englishDefinition: learningOptionalString(json, 'englishDefinition'),
      example: learningOptionalString(json, 'example'),
      audioUrl: _mediaUrl(json['audioUrl'], 'audioUrl'),
      imageUrl: _mediaUrl(json['imageUrl'], 'imageUrl'),
      favorite: _requiredBool(json, 'favorite'),
      viewed: _requiredBool(json, 'viewed'),
      learned: _requiredBool(json, 'learned'),
      quality: quality,
      topicIds: topicIds,
      topics: topics == null ? null : List.unmodifiable(topics),
    );
  }

  StudentVocabularyWord toDomain() => StudentVocabularyWord(
    id: vocabularyId,
    topicId: topicId,
    topicName: topicName,
    word: word,
    phonetic: phonetic,
    partOfSpeech: partOfSpeech,
    definition: definition,
    englishDefinition: englishDefinition,
    example: example,
    audioUrl: audioUrl,
    imageUrl: imageUrl,
    favorite: favorite,
    viewed: viewed,
    learned: learned,
    quality: quality,
    topicIds: topicIds,
    topics: topics?.map((item) => item.toDomain()).toList(growable: false),
  );
}

class StudentVocabularyRecentWordDto {
  const StudentVocabularyRecentWordDto({
    required this.vocabularyId,
    required this.word,
  });

  final String vocabularyId;
  final String word;

  factory StudentVocabularyRecentWordDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Recent vocabulary word');
    return StudentVocabularyRecentWordDto(
      vocabularyId: learningRequiredString(json, 'vocabularyId'),
      word: learningRequiredString(json, 'word'),
    );
  }

  StudentVocabularyRecentWord toDomain() =>
      StudentVocabularyRecentWord(vocabularyId: vocabularyId, word: word);
}

class StudentVocabularyRecentTopicDto {
  const StudentVocabularyRecentTopicDto({
    required this.topicId,
    required this.name,
    required this.lastWord,
    required this.resumeUnavailable,
  });

  final String topicId;
  final String name;
  final StudentVocabularyRecentWordDto? lastWord;
  final bool resumeUnavailable;

  factory StudentVocabularyRecentTopicDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Recent vocabulary topic');
    final rawLastWord = json['lastWord'];
    final rawResumeUnavailable = json['resumeUnavailable'];
    if (rawResumeUnavailable != null && rawResumeUnavailable is! bool) {
      throw const FormatException('resumeUnavailable must be a boolean.');
    }
    return StudentVocabularyRecentTopicDto(
      topicId: learningRequiredString(json, 'topicId'),
      name: learningRequiredString(json, 'name'),
      lastWord: rawLastWord == null
          ? null
          : StudentVocabularyRecentWordDto.fromObject(rawLastWord),
      resumeUnavailable: rawResumeUnavailable as bool? ?? false,
    );
  }

  StudentVocabularyRecentTopic toDomain() => StudentVocabularyRecentTopic(
    topicId: topicId,
    name: name,
    lastWord: lastWord?.toDomain(),
    resumeUnavailable: resumeUnavailable,
  );
}

class StudentVocabularyRecentResponseDto {
  const StudentVocabularyRecentResponseDto({required this.items});

  final List<StudentVocabularyRecentTopicDto> items;

  factory StudentVocabularyRecentResponseDto.fromObject(Object? value) {
    final json = learningJsonMap(value, context: 'Recent vocabulary response');
    final rawItems = json['items'];
    if (rawItems is! List) {
      throw const FormatException('Recent vocabulary items must be a list.');
    }
    if (rawItems.length > 10) {
      throw const FormatException(
        'Recent vocabulary may contain at most 10 items.',
      );
    }
    return StudentVocabularyRecentResponseDto(
      items: List.unmodifiable(
        rawItems.map(StudentVocabularyRecentTopicDto.fromObject),
      ),
    );
  }
}
