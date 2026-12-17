class PersonalVocabularyTopic {
  const PersonalVocabularyTopic({
    required this.id,
    required this.name,
    required this.vocabularyCount,
    this.createdAt,
    this.updatedAt,
  });

  final String id;
  final String name;
  final int vocabularyCount;
  final DateTime? createdAt;
  final DateTime? updatedAt;
}

class PersonalVocabularyWord {
  const PersonalVocabularyWord({
    required this.id,
    required this.topicId,
    required this.word,
    required this.definition,
    this.phonetic,
    this.example,
    this.createdAt,
    this.updatedAt,
  });

  final String id;
  final String topicId;
  final String word;
  final String definition;
  final String? phonetic;
  final String? example;
  final DateTime? createdAt;
  final DateTime? updatedAt;
}
