import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/core/errors/app_exception.dart';
import 'package:toeic_mobile/features/learning/data_sources/student_vocabulary_data_source.dart';
import 'package:toeic_mobile/features/learning/models/student_vocabulary_dtos.dart';
import 'package:toeic_mobile/features/learning/repositories/student_vocabulary_repository.dart';

void main() {
  test('maps the Student Vocabulary topic DTO to the domain model', () async {
    var userId = 'student-1';

    final repository = ApiStudentVocabularyRepository(
      remoteDataSource: _FakeStudentVocabularyDataSource(
        topic: _topicDto('topic-1'),
      ),
      currentUserId: () => userId,
    );

    final topic = await repository.getTopic('topic-1');

    expect(topic.id, 'topic-1');
    expect(topic.name, 'Business');
    expect(topic.progress.learned, 3);
    expect(topic.favorite, isTrue);
  });

  test('rejects an in-flight response after account scope reset', () async {
    var userId = 'student-1';
    final completer = Completer<StudentVocabularyTopicDto>();

    final repository = ApiStudentVocabularyRepository(
      remoteDataSource: _FakeStudentVocabularyDataSource(
        topicCompleter: completer,
      ),
      currentUserId: () => userId,
    );

    final pending = repository.getTopic('topic-1');

    userId = 'student-2';
    repository.resetForUserScopeChange();
    completer.complete(_topicDto('topic-1'));

    await expectLater(
      pending,
      throwsA(
        isA<AppException>().having(
          (error) => error.type,
          'type',
          AppExceptionType.cancelled,
        ),
      ),
    );
  });

  test('API repository requires an authenticated account', () async {
    final repository = ApiStudentVocabularyRepository(
      remoteDataSource: _FakeStudentVocabularyDataSource(
        topic: _topicDto('topic-1'),
      ),
      currentUserId: () => null,
    );

    await expectLater(
      repository.getTopic('topic-1'),
      throwsA(
        isA<AppException>().having(
          (error) => error.type,
          'type',
          AppExceptionType.unauthorized,
        ),
      ),
    );
  });
}

StudentVocabularyTopicDto _topicDto(String id) {
  return StudentVocabularyTopicDto(
    topicId: id,
    topicName: 'Business',
    vocabularyCount: 10,
    favorite: true,
    progress: const StudentVocabularyTopicProgressDto(
      total: 10,
      learned: 3,
      due: 2,
      mastered: 1,
    ),
  );
}

class _FakeStudentVocabularyDataSource implements StudentVocabularyDataSource {
  _FakeStudentVocabularyDataSource({this.topic, this.topicCompleter});

  final StudentVocabularyTopicDto? topic;
  final Completer<StudentVocabularyTopicDto>? topicCompleter;

  @override
  Future<StudentVocabularyTopicDto> getTopic(String topicId) {
    if (topicCompleter != null) {
      return topicCompleter!.future;
    }

    return Future.value(topic ?? _topicDto(topicId));
  }

  @override
  noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
