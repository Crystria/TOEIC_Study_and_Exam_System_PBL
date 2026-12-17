import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/learning/models/learning_dtos.dart';

void main() {
  test('reads PERSONAL due count from Learning progress summary', () {
    final summary = LearningProgressSummaryDto.fromObject({
      'reviewedVocabularies': 40,
      'vocabulariesLearned': 22,
      'dueVocabularies': 7,
      'grammarLessonsCompleted': 4,
      'sessionsCompleted': 5,
      'libraries': {
        'SHARED': {'reviewed': 40, 'learned': 22, 'due': 7},
        'PERSONAL': {'reviewed': 8, 'learned': 5, 'due': 3},
      },
      'updatedAt': '2026-12-17T03:00:00.000Z',
    }).toDomain();

    expect(summary.dueVocabularies, 7);
    expect(summary.personalDueVocabularies, 3);
    expect(summary.personalVocabulariesLearned, 5);
  });

  test('preserves compatibility when older summary has no library breakdown', () {
    final summary = LearningProgressSummaryDto.fromObject({
      'reviewedVocabularies': 40,
      'vocabulariesLearned': 22,
      'dueVocabularies': 7,
      'grammarLessonsCompleted': 4,
      'sessionsCompleted': 5,
      'updatedAt': null,
    }).toDomain();

    expect(summary.personalDueVocabularies, 0);
    expect(summary.personalVocabulariesLearned, 0);
  });
}
