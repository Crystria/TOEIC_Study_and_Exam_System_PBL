import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/learning/models/learning_dtos.dart';
import 'package:toeic_mobile/features/learning/models/student_vocabulary_dtos.dart';

void main() {
  group('StudentVocabularyTopicDto', () {
    test('parses per-user favorite and authoritative progress', () {
      final dto = StudentVocabularyTopicDto.fromObject({
        'topicId': 'topic-1',
        'topicName': 'Business',
        'vocabularyCount': 12,
        'favorite': true,
        'progress': {'total': 12, 'learned': 5, 'due': 2, 'mastered': 1},
      });

      expect(dto.toDomain().id, 'topic-1');
      expect(dto.toDomain().favorite, isTrue);
      expect(dto.toDomain().progress.learned, 5);
      expect(dto.toDomain().progress.due, 2);
    });

    test('rejects progress counts greater than total', () {
      expect(
        () => StudentVocabularyTopicDto.fromObject({
          'topicId': 'topic-1',
          'topicName': 'Business',
          'vocabularyCount': 2,
          'favorite': false,
          'progress': {'total': 2, 'learned': 3, 'due': 0, 'mastered': 0},
        }),
        throwsFormatException,
      );
    });
  });

  group('StudentVocabularyWordDto', () {
    Map<String, Object?> wordJson({Object? quality = 4}) {
      return {
        'vocabularyId': 'word-1',
        'topicId': 'topic-1',
        'topicName': 'Business',
        'topicIds': ['topic-1', 'topic-2'],
        'topics': [
          {'topicId': 'topic-1', 'topicName': 'Business'},
          {'topicId': 'topic-2', 'topicName': 'Meetings'},
        ],
        'word': 'negotiate',
        'phonetic': '/nɪˈɡəʊʃieɪt/',
        'partOfSpeech': 'verb',
        'definition': 'đàm phán',
        'englishDefinition': 'to discuss in order to reach an agreement',
        'example': 'They negotiated a new contract.',
        'audioUrl': 'https://cdn.example.test/negotiate.mp3',
        'imageUrl': 'https://cdn.example.test/negotiate.png',
        'favorite': true,
        'viewed': true,
        'learned': true,
        'quality': quality,
      };
    }

    test('preserves the topic context and multiple topic memberships', () {
      final dto = StudentVocabularyWordDto.fromObject(
        wordJson(),
        expectedTopicId: 'topic-1',
      );
      final domain = dto.toDomain();

      expect(domain.id, 'word-1');
      expect(domain.favorite, isTrue);
      expect(domain.viewed, isTrue);
      expect(domain.learned, isTrue);
      expect(domain.quality, 4);
      expect(domain.topicIds, ['topic-1', 'topic-2']);
      expect(domain.topics?.map((item) => item.topicName), [
        'Business',
        'Meetings',
      ]);
    });

    test('does not invent memberships when Backend omits them', () {
      final json = wordJson()
        ..remove('topicIds')
        ..remove('topics');

      final dto = StudentVocabularyWordDto.fromObject(
        json,
        expectedTopicId: 'topic-1',
      );

      expect(dto.topicId, 'topic-1');
      expect(dto.topicIds, isNull);
      expect(dto.topics, isNull);
    });

    test('rejects a mismatched requested topic and invalid quality', () {
      expect(
        () => StudentVocabularyWordDto.fromObject(
          wordJson(),
          expectedTopicId: 'different-topic',
        ),
        throwsFormatException,
      );

      expect(
        () => StudentVocabularyWordDto.fromObject(
          wordJson(quality: 6),
          expectedTopicId: 'topic-1',
        ),
        throwsFormatException,
      );
    });

    test('parses nullable recent word and resume availability', () {
      final dto = StudentVocabularyRecentTopicDto.fromObject({
        'topicId': 'topic-1',
        'name': 'Business',
        'lastWord': null,
        'resumeUnavailable': false,
      });

      expect(dto.toDomain().lastWord, isNull);
      expect(dto.toDomain().resumeUnavailable, isFalse);
    });
  });

  test('LearningPageDto parses paginated student vocabulary topics', () {
    final page = LearningPageDto<StudentVocabularyTopicDto>.fromObject({
      'items': [
        {
          'topicId': 'topic-1',
          'topicName': 'Business',
          'vocabularyCount': 1,
          'favorite': false,
          'progress': {'total': 1, 'learned': 0, 'due': 0, 'mastered': 0},
        },
      ],
      'total': 1,
      'page': 1,
      'size': 20,
      'totalPages': 1,
    }, parseItem: StudentVocabularyTopicDto.fromObject);

    expect(page.items, hasLength(1));
    expect(page.totalPages, 1);
  });
}
