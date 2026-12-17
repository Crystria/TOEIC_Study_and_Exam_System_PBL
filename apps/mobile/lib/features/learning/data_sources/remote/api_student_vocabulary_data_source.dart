import '../../models/learning_dtos.dart';
import '../../models/student_vocabulary_dtos.dart';
import '../../requests/student_vocabulary_requests.dart';
import '../../services/student_vocabulary_api_service.dart';
import '../student_vocabulary_data_source.dart';

/// Production adapter. It deliberately has no local/mock fallback.
class ApiStudentVocabularyDataSource implements StudentVocabularyDataSource {
  ApiStudentVocabularyDataSource({required StudentVocabularyApiService service})
    : _service = service;

  final StudentVocabularyApiService _service;

  @override
  Future<LearningPageDto<StudentVocabularyTopicDto>> listTopics({
    required StudentVocabularyPageQueryDto query,
  }) => _service.listTopics(query: query);

  @override
  Future<StudentVocabularyTopicDto> getTopic(String topicId) =>
      _service.getTopic(topicId);

  @override
  Future<LearningPageDto<StudentVocabularyWordDto>> listWords({
    required String topicId,
    required StudentVocabularyWordsQueryDto query,
  }) => _service.listWords(topicId: topicId, query: query);

  @override
  Future<StudentVocabularyWordDto> getWord({
    required String topicId,
    required String wordId,
  }) => _service.getWord(topicId: topicId, wordId: wordId);

  @override
  Future<LearningPageDto<StudentVocabularyTopicDto>> listFavoriteTopics({
    required StudentVocabularyPageQueryDto query,
  }) => _service.listFavoriteTopics(query: query);

  @override
  Future<LearningPageDto<StudentVocabularyWordDto>> listFavoriteWords({
    required StudentVocabularyPageQueryDto query,
  }) => _service.listFavoriteWords(query: query);

  @override
  Future<List<StudentVocabularyRecentTopicDto>> getRecentTopics() =>
      _service.getRecentTopics();

  @override
  Future<void> visitTopic(String topicId) => _service.visitTopic(topicId);

  @override
  Future<void> markWordViewed({
    required String topicId,
    required String wordId,
  }) => _service.markWordViewed(topicId: topicId, wordId: wordId);

  @override
  Future<void> setTopicFavorite({
    required String topicId,
    required bool favorite,
  }) => _service.setTopicFavorite(topicId: topicId, favorite: favorite);

  @override
  Future<void> setWordFavorite({
    required String wordId,
    required bool favorite,
  }) => _service.setWordFavorite(wordId: wordId, favorite: favorite);

  @override
  Future<void> hideRecentTopic(String topicId) =>
      _service.hideRecentTopic(topicId);
}
