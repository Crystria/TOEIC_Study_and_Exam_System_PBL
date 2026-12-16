import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/endpoints.dart';
import '../models/learning_dtos.dart';
import '../models/student_vocabulary_dtos.dart';
import '../requests/student_vocabulary_requests.dart';

/// Thin HTTP/DTO adapter for learner-specific vocabulary state.
///
/// This service is intentionally separate from LearningApiService: the
/// Student Vocabulary endpoints expose per-user favorites, views, recents and
/// progress, while the existing Learning API exposes shared content.
class StudentVocabularyApiService {
  StudentVocabularyApiService({required ApiClient client}) : _client = client;

  final ApiClient _client;

  Future<LearningPageDto<StudentVocabularyTopicDto>> listTopics({
    StudentVocabularyPageQueryDto query = const StudentVocabularyPageQueryDto(),
  }) async {
    final response = await _client.get<Object?>(
      '${Endpoints.learning.studentVocabulary}/topics',
      queryParameters: query.toQueryParameters(),
    );
    return LearningPageDto<StudentVocabularyTopicDto>.fromObject(
      response.data,
      parseItem: StudentVocabularyTopicDto.fromObject,
    );
  }

  Future<StudentVocabularyTopicDto> getTopic(String topicId) async {
    final response = await _client.get<Object?>(
      Endpoints.learning.studentVocabularyTopic(topicId),
    );
    final topic = StudentVocabularyTopicDto.fromObject(response.data);
    if (topic.topicId != topicId) {
      throw const FormatException(
        'Student topic response ID does not match the requested ID.',
      );
    }
    return topic;
  }

  Future<LearningPageDto<StudentVocabularyWordDto>> listWords({
    required String topicId,
    StudentVocabularyWordsQueryDto query =
        const StudentVocabularyWordsQueryDto(),
  }) async {
    final response = await _client.get<Object?>(
      Endpoints.learning.studentVocabularyWords(topicId),
      queryParameters: query.toQueryParameters(),
    );
    return LearningPageDto<StudentVocabularyWordDto>.fromObject(
      response.data,
      parseItem: (item) =>
          StudentVocabularyWordDto.fromObject(item, expectedTopicId: topicId),
    );
  }

  Future<StudentVocabularyWordDto> getWord({
    required String topicId,
    required String wordId,
  }) async {
    final response = await _client.get<Object?>(
      Endpoints.learning.studentVocabularyWord(topicId, wordId),
    );
    final word = StudentVocabularyWordDto.fromObject(
      response.data,
      expectedTopicId: topicId,
    );
    if (word.vocabularyId != wordId) {
      throw const FormatException(
        'Student word response ID does not match the requested ID.',
      );
    }
    return word;
  }

  Future<LearningPageDto<StudentVocabularyTopicDto>> listFavoriteTopics({
    StudentVocabularyPageQueryDto query = const StudentVocabularyPageQueryDto(),
  }) async {
    final response = await _client.get<Object?>(
      Endpoints.learning.studentVocabularyFavoriteTopics,
      queryParameters: query.toQueryParameters(),
    );
    return LearningPageDto<StudentVocabularyTopicDto>.fromObject(
      response.data,
      parseItem: StudentVocabularyTopicDto.fromObject,
    );
  }

  Future<LearningPageDto<StudentVocabularyWordDto>> listFavoriteWords({
    StudentVocabularyPageQueryDto query = const StudentVocabularyPageQueryDto(),
  }) async {
    final response = await _client.get<Object?>(
      Endpoints.learning.studentVocabularyFavoriteWords,
      queryParameters: query.toQueryParameters(),
    );
    return LearningPageDto<StudentVocabularyWordDto>.fromObject(
      response.data,
      parseItem: StudentVocabularyWordDto.fromObject,
    );
  }

  Future<List<StudentVocabularyRecentTopicDto>> getRecentTopics() async {
    final response = await _client.get<Object?>(
      Endpoints.learning.studentVocabularyRecent,
    );
    return StudentVocabularyRecentResponseDto.fromObject(response.data).items;
  }

  Future<void> visitTopic(String topicId) => _expectNoContent(
    () => _client.put<Object?>(
      Endpoints.learning.visitStudentVocabularyTopic(topicId),
    ),
    operation: 'visit topic',
  );

  Future<void> markWordViewed({
    required String topicId,
    required String wordId,
  }) => _expectNoContent(
    () => _client.put<Object?>(
      Endpoints.learning.viewStudentVocabularyWord(topicId, wordId),
    ),
    operation: 'view word',
  );

  Future<void> setTopicFavorite({
    required String topicId,
    required bool favorite,
  }) => _expectNoContent(
    () => favorite
        ? _client.put<Object?>(
            Endpoints.learning.studentVocabularyFavoriteTopic(topicId),
          )
        : _client.delete<Object?>(
            Endpoints.learning.studentVocabularyFavoriteTopic(topicId),
          ),
    operation: 'set topic favorite',
  );

  Future<void> setWordFavorite({
    required String wordId,
    required bool favorite,
  }) => _expectNoContent(
    () => favorite
        ? _client.put<Object?>(
            Endpoints.learning.studentVocabularyFavoriteWord(wordId),
          )
        : _client.delete<Object?>(
            Endpoints.learning.studentVocabularyFavoriteWord(wordId),
          ),
    operation: 'set word favorite',
  );

  Future<void> hideRecentTopic(String topicId) => _expectNoContent(
    () => _client.delete<Object?>(
      Endpoints.learning.hideStudentVocabularyRecent(topicId),
    ),
    operation: 'hide recent topic',
  );

  Future<void> _expectNoContent(
    Future<Response<Object?>> Function() request, {
    required String operation,
  }) async {
    final response = await request();
    if (response.statusCode != 204) {
      throw FormatException(
        'Student Vocabulary $operation must return HTTP 204; '
        'received ${response.statusCode}.',
      );
    }
  }
}
