import '../../../core/errors/app_exception.dart';
import '../models/personal_vocabulary_models.dart';
import 'personal_vocabulary_repository.dart';

class UnavailablePersonalVocabularyRepository
    implements PersonalVocabularyRepository {
  const UnavailablePersonalVocabularyRepository();
  AppException _unavailable() => const AppException.unknown(
    message: 'Từ vựng cá nhân cần Learning API từ Backend. Không có dữ liệu thay thế trong Test Data.',
  );
  @override
  Future<List<PersonalVocabularyTopic>> listTopics({String? keyword}) async =>
      throw _unavailable();
  @override
  Future<PersonalVocabularyTopic> getTopic(String topicId) async =>
      throw _unavailable();
  @override
  Future<PersonalVocabularyTopic> createTopic(String topicName) async =>
      throw _unavailable();
  @override
  Future<PersonalVocabularyTopic> updateTopic({
    required String topicId,
    required String topicName,
  }) async => throw _unavailable();
  @override
  Future<void> deleteTopic(String topicId) async => throw _unavailable();
  @override
  Future<List<PersonalVocabularyWord>> listWords({
    required String topicId,
    String? keyword,
  }) async => throw _unavailable();
  @override
  Future<PersonalVocabularyWord> getWord(String vocabularyId) async =>
      throw _unavailable();
  @override
  Future<PersonalVocabularyWord> createWord({
    required String topicId,
    required String word,
    required String definition,
    String? phonetic,
    String? example,
  }) async => throw _unavailable();
  @override
  Future<PersonalVocabularyWord> updateWord({
    required String vocabularyId,
    String? topicId,
    String? word,
    String? definition,
    String? phonetic,
    String? example,
  }) async => throw _unavailable();
  @override
  Future<void> deleteWord(String vocabularyId) async => throw _unavailable();
  @override
  void resetForUserScopeChange() {}
}
