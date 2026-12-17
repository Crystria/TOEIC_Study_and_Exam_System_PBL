import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/learning/requests/student_vocabulary_requests.dart';

void main() {
  group('StudentVocabularyPageQueryDto', () {
    test('trims keyword and sends pagination parameters', () {
      final query = StudentVocabularyPageQueryDto(
        page: 2,
        size: 25,
        keyword: '  business  ',
      );

      expect(query.toQueryParameters(), {
        'page': 2,
        'size': 25,
        'keyword': 'business',
      });
    });

    test('omits an empty keyword', () {
      expect(
        const StudentVocabularyPageQueryDto(keyword: '  ').toQueryParameters(),
        {'page': 1, 'size': 20},
      );
    });

    test('rejects invalid page, size and oversized keyword', () {
      expect(
        () => const StudentVocabularyPageQueryDto(page: 0).toQueryParameters(),
        throwsArgumentError,
      );

      expect(
        () => const StudentVocabularyPageQueryDto(size: 51).toQueryParameters(),
        throwsArgumentError,
      );

      expect(
        () =>
            StudentVocabularyPageQueryDto(keyword: List.filled(256, 'x').join())
                .toQueryParameters(),
        throwsArgumentError,
      );
    });
  });

  test('StudentVocabularyWordsQueryDto sends the exact Backend status', () {
    const query = StudentVocabularyWordsQueryDto(
      page: 3,
      size: 10,
      keyword: 'meeting',
      status: StudentVocabularyStatus.uncertain,
    );

    expect(query.toQueryParameters(), {
      'page': 3,
      'size': 10,
      'keyword': 'meeting',
      'status': 'uncertain',
    });
  });
}
