import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/learning/models/personal_vocabulary_dtos.dart';

void main() {
  test('parses personal topic metadata and dates', () {
    final dto = PersonalVocabularyTopicDto.fromObject({
      'topicId': 'topic-1',
      'topicName': 'My words',
      'vocabularyCount': 7,
      'createdAt': '2026-12-17T08:00:00.000Z',
      'updatedAt': '2026-12-17T09:00:00.000Z',
      'deletedAt': null,
    });
    expect(dto.toModel().name, 'My words');
    expect(dto.toModel().vocabularyCount, 7);
    expect(dto.createdAt, isNotNull);
  });

  test('parses optional personal word fields and explicitly nullable media contract', () {
    final dto = PersonalVocabularyWordDto.fromObject({
      'vocabularyId': 'word-1',
      'topicId': 'topic-1',
      'word': 'allocate',
      'phonetic': null,
      'definition': 'phân bổ',
      'example': null,
      'audioUrl': null,
      'imageUrl': null,
    });
    expect(dto.toModel().word, 'allocate');
    expect(dto.phonetic, isNull);
    expect(dto.example, isNull);
  });

  test('rejects inconsistent pagination metadata', () {
    expect(
      () => PersonalVocabularyPageDto<String>.fromObject({
        'items': [],
        'total': 5,
        'page': 1,
        'size': 2,
        'totalPages': 9,
      }, parseItem: (value) => value.toString()),
      throwsFormatException,
    );
  });

  test('rejects out-of-range page metadata and item overflow', () {
    Map<String, dynamic> page({
      required int page,
      required int total,
      required int totalPages,
      List<String> items = const [],
    }) => {
      'items': items,
      'total': total,
      'page': page,
      'size': 2,
      'totalPages': totalPages,
    };

    expect(
      () => PersonalVocabularyPageDto<String>.fromObject(
        page(page: 2, total: 1, totalPages: 1),
        parseItem: (value) => value.toString(),
      ),
      throwsFormatException,
    );
    expect(
      () => PersonalVocabularyPageDto<String>.fromObject(
        page(page: 1, total: 1, totalPages: 1, items: ['a', 'b', 'c']),
        parseItem: (value) => value.toString(),
      ),
      throwsFormatException,
    );
    expect(
      () => PersonalVocabularyPageDto<String>.fromObject(
        page(page: 1, total: 0, totalPages: 0, items: ['unexpected']),
        parseItem: (value) => value.toString(),
      ),
      throwsFormatException,
    );
  });

  test('rejects out-of-range page metadata and item overflow', () {
    Map<String, dynamic> page({
      required int page,
      required int total,
      required int totalPages,
      List<String> items = const [],
    }) => {
      'items': items,
      'total': total,
      'page': page,
      'size': 2,
      'totalPages': totalPages,
    };

    expect(
      () => PersonalVocabularyPageDto<String>.fromObject(
        page(page: 2, total: 1, totalPages: 1),
        parseItem: (value) => value.toString(),
      ),
      throwsFormatException,
    );
    expect(
      () => PersonalVocabularyPageDto<String>.fromObject(
        page(page: 1, total: 1, totalPages: 1, items: ['a', 'b', 'c']),
        parseItem: (value) => value.toString(),
      ),
      throwsFormatException,
    );
    expect(
      () => PersonalVocabularyPageDto<String>.fromObject(
        page(page: 1, total: 0, totalPages: 0, items: ['unexpected']),
        parseItem: (value) => value.toString(),
      ),
      throwsFormatException,
    );
  });
}
