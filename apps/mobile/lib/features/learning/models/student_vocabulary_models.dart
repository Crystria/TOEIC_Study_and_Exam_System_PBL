/// Student-specific vocabulary state returned by the Student Vocabulary API.
///
/// These models are deliberately separate from LearningTopic/LearningVocabulary:
/// the latter describe shared content, while these also contain per-user state.
class StudentVocabularyTopicProgress {
  const StudentVocabularyTopicProgress({
    required this.total,
    required this.learned,
    required this.due,
    required this.mastered,
  });

  final int total;
  final int learned;
  final int due;
  final int mastered;
}

class StudentVocabularyTopic {
  const StudentVocabularyTopic({
    required this.id,
    required this.name,
    required this.vocabularyCount,
    required this.favorite,
    required this.progress,
  });

  final String id;
  final String name;
  final int vocabularyCount;
  final bool favorite;
  final StudentVocabularyTopicProgress progress;
}

class StudentVocabularyTopicMembership {
  const StudentVocabularyTopicMembership({
    required this.topicId,
    required this.topicName,
  });

  final String topicId;
  final String topicName;
}

class StudentVocabularyWord {
  const StudentVocabularyWord({
    required this.id,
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

  final String id;

  /// The topic context used to retrieve this row. Null is possible for a
  /// favorite word when the legacy primary topic is no longer populated.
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

  /// These flags are owned by the authenticated learner, not shared content.
  final bool favorite;
  final bool viewed;
  final bool learned;
  final int? quality;

  /// Null means the API did not provide the membership relation. In
  /// particular, do not interpret [topicId] as the complete membership list.
  final List<String>? topicIds;
  final List<StudentVocabularyTopicMembership>? topics;
}

class StudentVocabularyRecentWord {
  const StudentVocabularyRecentWord({
    required this.vocabularyId,
    required this.word,
  });

  final String vocabularyId;
  final String word;
}

class StudentVocabularyRecentTopic {
  const StudentVocabularyRecentTopic({
    required this.topicId,
    required this.name,
    required this.lastWord,
    required this.resumeUnavailable,
  });

  final String topicId;
  final String name;
  final StudentVocabularyRecentWord? lastWord;
  final bool resumeUnavailable;
}

class StudentVocabularyPage<T> {
  const StudentVocabularyPage({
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
}
