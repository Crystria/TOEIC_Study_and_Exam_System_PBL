import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/learning/requests/personal_vocabulary_requests.dart';

void main() {
  test('trims personal topic creation body', () {
    expect(
      CreatePersonalVocabularyTopicRequestDto(topicName: '  My TOEIC words ')
          .toJson(),
      {'topicName': 'My TOEIC words'},
    );
  });

  test(
    'creates a personal word request with nullable optional fields omitted',
    () {
      final request = CreatePersonalVocabularyWordRequestDto(
        topicId: _uuid(100),
        word: ' allocate ',
        definition: ' distribute ',
      );
      expect(request.toJson(), {
        'topicId': _uuid(100),
        'word': 'allocate',
        'definition': 'distribute',
      });
    },
  );

  test('rejects empty required fields and empty patch bodies', () {
    expect(
      () => CreatePersonalVocabularyTopicRequestDto(topicName: '  '),
      throwsArgumentError,
    );
    expect(
      () => CreatePersonalVocabularyWordRequestDto(
        topicId: 't',
        word: 'x',
        definition: '',
      ),
      throwsArgumentError,
    );
    expect(() => UpdatePersonalVocabularyWordRequestDto(), throwsArgumentError);
  });

  test('allows explicit null/omission semantics for optional fields', () {
    final patch = UpdatePersonalVocabularyWordRequestDto(word: 'changed');
    expect(patch.toJson(), {'word': 'changed'});
    final clearOptional = UpdatePersonalVocabularyWordRequestDto(
      phonetic: null,
      example: null,
      includePhonetic: true,
      includeExample: true,
    );
    expect(clearOptional.toJson(), {'phonetic': null, 'example': null});
  });

  test('validates optional topic filter as a UUID', () {
    expect(
      () =>
          PersonalVocabularyQueryDto(topicId: 'not-a-uuid').toQueryParameters(),
      throwsArgumentError,
    );
    expect(
      PersonalVocabularyQueryDto(topicId: _uuid(101))
          .toQueryParameters()['topicId'],
      _uuid(101),
    );
  });

  test('validates optional topic filter as a UUID', () {
    expect(
      () =>
          PersonalVocabularyQueryDto(topicId: 'not-a-uuid').toQueryParameters(),
      throwsArgumentError,
    );
    expect(
      PersonalVocabularyQueryDto(topicId: _uuid(101))
          .toQueryParameters()['topicId'],
      _uuid(101),
    );
  });
}

String _uuid(int value) =>
    '00000000-0000-4000-8000-${value.toString().padLeft(12, '0')}';
