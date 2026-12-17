import '../models/learning_dtos.dart';
import '../models/student_vocabulary_dtos.dart';
import '../requests/student_vocabulary_requests.dart';

/// Transport contract for learner-specific vocabulary data.
///
/// Implementations return DTOs so API and Test Data use the same repository
/// mapping and validation path.
abstract interface class StudentVocabularyDataSource {
  Future<LearningPageDto<StudentVocabularyTopicDto>> listTopics({
    required StudentVocabularyPageQueryDto query,
  });

  Future<StudentVocabularyTopicDto> getTopic(String topicId);

  Future<LearningPageDto<StudentVocabularyWordDto>> listWords({
    required String topicId,
    required StudentVocabularyWordsQueryDto query,
  });

  Future<StudentVocabularyWordDto> getWord({
    required String topicId,
    required String wordId,
  });

  Future<LearningPageDto<StudentVocabularyTopicDto>> listFavoriteTopics({
    required StudentVocabularyPageQueryDto query,
  });

  Future<LearningPageDto<StudentVocabularyWordDto>> listFavoriteWords({
    required StudentVocabularyPageQueryDto query,
  });

  Future<List<StudentVocabularyRecentTopicDto>> getRecentTopics();

  Future<void> visitTopic(String topicId);

  Future<void> markWordViewed({
    required String topicId,
    required String wordId,
  });

  Future<void> setTopicFavorite({
    required String topicId,
    required bool favorite,
  });

  Future<void> setWordFavorite({
    required String wordId,
    required bool favorite,
  });

  Future<void> hideRecentTopic(String topicId);
}
