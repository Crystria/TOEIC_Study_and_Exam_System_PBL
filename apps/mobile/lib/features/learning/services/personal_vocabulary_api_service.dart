import 'package:dio/dio.dart';

import '../../../core/network/api_client.dart';
import '../../../core/network/endpoints.dart';
import '../models/learning_dtos.dart';
import '../models/personal_vocabulary_dtos.dart';
import '../requests/personal_vocabulary_requests.dart';

class PersonalVocabularyApiService {
  PersonalVocabularyApiService({required ApiClient client}) : _client = client;
  final ApiClient _client;

  Future<PersonalVocabularyPageDto<PersonalVocabularyTopicDto>> listTopics({
    required PersonalVocabularyQueryDto query,
  }) async {
    final response = await _client.get<Object?>(
      Endpoints.learning.listPersonalVocabularyTopics,
      queryParameters: query.toQueryParameters(),
    );
    return PersonalVocabularyPageDto<PersonalVocabularyTopicDto>.fromObject(
      response.data,
      parseItem: PersonalVocabularyTopicDto.fromObject,
    );
  }

  Future<PersonalVocabularyTopicDto> getTopic(String topicId) async {
    final response = await _client.get<Object?>(
      Endpoints.learning.personalVocabularyTopic(topicId),
    );
    return PersonalVocabularyTopicDto.fromObject(response.data);
  }

  Future<PersonalVocabularyTopicDto> createTopic({
    required CreatePersonalVocabularyTopicRequestDto request,
    required String idempotencyKey,
  }) async {
    final response = await _client.post<Object?>(
      Endpoints.learning.listPersonalVocabularyTopics,
      data: request.toJson(),
      options: Options(
        headers: <String, Object>{'Idempotency-Key': idempotencyKey},
      ),
    );
    return PersonalVocabularyTopicDto.fromObject(response.data);
  }

  Future<PersonalVocabularyTopicDto> updateTopic({
    required String topicId,
    required UpdatePersonalVocabularyTopicRequestDto request,
  }) async {
    final response = await _client.patch<Object?>(
      Endpoints.learning.personalVocabularyTopic(topicId),
      data: request.toJson(),
    );
    final dto = PersonalVocabularyTopicDto.fromObject(response.data);
    if (dto.topicId != topicId)
      throw const FormatException(
        'Personal topic update returned a mismatched ID.',
      );
    return dto;
  }

  Future<void> deleteTopic(String topicId) async {
    final response = await _client.delete<Object?>(
      Endpoints.learning.personalVocabularyTopic(topicId),
    );
    final json = learningJsonMap(
      response.data,
      context: 'Personal topic delete receipt',
    );
    if (json['success'] != true || json['id'] != topicId) {
      throw const FormatException('Personal topic delete receipt is invalid.');
    }
  }

  Future<PersonalVocabularyPageDto<PersonalVocabularyWordDto>> listWords({
    required PersonalVocabularyQueryDto query,
  }) async {
    final response = await _client.get<Object?>(
      Endpoints.learning.listPersonalVocabularies,
      queryParameters: query.toQueryParameters(),
    );
    return PersonalVocabularyPageDto<PersonalVocabularyWordDto>.fromObject(
      response.data,
      parseItem: PersonalVocabularyWordDto.fromObject,
    );
  }

  Future<PersonalVocabularyWordDto> getWord(String vocabularyId) async {
    final response = await _client.get<Object?>(
      Endpoints.learning.personalVocabulary(vocabularyId),
    );
    return PersonalVocabularyWordDto.fromObject(response.data);
  }

  Future<PersonalVocabularyWordDto> createWord({
    required CreatePersonalVocabularyWordRequestDto request,
    required String idempotencyKey,
  }) async {
    final response = await _client.post<Object?>(
      Endpoints.learning.listPersonalVocabularies,
      data: request.toJson(),
      options: Options(
        headers: <String, Object>{'Idempotency-Key': idempotencyKey},
      ),
    );
    return PersonalVocabularyWordDto.fromObject(response.data);
  }

  Future<PersonalVocabularyWordDto> updateWord({
    required String vocabularyId,
    required UpdatePersonalVocabularyWordRequestDto request,
  }) async {
    final response = await _client.patch<Object?>(
      Endpoints.learning.personalVocabulary(vocabularyId),
      data: request.toJson(),
    );
    final dto = PersonalVocabularyWordDto.fromObject(response.data);
    if (dto.vocabularyId != vocabularyId)
      throw const FormatException(
        'Personal word update returned a mismatched ID.',
      );
    return dto;
  }

  Future<void> deleteWord(String vocabularyId) async {
    final response = await _client.delete<Object?>(
      Endpoints.learning.personalVocabulary(vocabularyId),
    );
    final json = learningJsonMap(
      response.data,
      context: 'Personal word delete receipt',
    );
    if (json['success'] != true || json['id'] != vocabularyId) {
      throw const FormatException('Personal word delete receipt is invalid.');
    }
  }
}
