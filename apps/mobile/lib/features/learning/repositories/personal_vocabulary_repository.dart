import '../models/personal_vocabulary_models.dart';

abstract interface class PersonalVocabularyRepository {
  Future<List<PersonalVocabularyTopic>> listTopics({String? keyword});
  Future<PersonalVocabularyTopic> getTopic(String topicId);
  Future<PersonalVocabularyTopic> createTopic(String topicName);
  Future<PersonalVocabularyTopic> updateTopic({
    required String topicId,
    required String topicName,
  });
  Future<void> deleteTopic(String topicId);
  Future<List<PersonalVocabularyWord>> listWords({
    required String topicId,
    String? keyword,
  });
  Future<PersonalVocabularyWord> getWord(String vocabularyId);
  Future<PersonalVocabularyWord> createWord({
    required String topicId,
    required String word,
    required String definition,
    String? phonetic,
    String? example,
  });
  Future<PersonalVocabularyWord> updateWord({
    required String vocabularyId,
    String? topicId,
    String? word,
    String? definition,
    String? phonetic,
    String? example,
  });
  Future<void> deleteWord(String vocabularyId);
  void resetForUserScopeChange();
}
