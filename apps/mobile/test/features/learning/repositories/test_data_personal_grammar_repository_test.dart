import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/learning/data_sources/test_data/learning_test_data_source.dart';
import 'package:toeic_mobile/features/learning/repositories/test_data_learning_repository.dart';

void main() {
  test(
    'supports personal grammar CRUD in Test Data and scopes rows per account',
    () async {
      var userId = 'user-a';
      final repository = TestDataLearningRepository(
        testDataSource: LearningTestDataSource(),
        currentUserId: () => userId,
      );
      final created = await repository.createPersonalGrammarLesson(
        lessonTitle: 'Past simple',
        category: 'Tenses',
        contentMarkdown: '# Past simple\nUsage',
      );
      expect(created.serverStatus, 'PRIVATE');
      expect(
        (await repository.getPersonalGrammarLessons()).single.id,
        created.id,
      );

      final updated = await repository.updatePersonalGrammarLesson(
        lessonId: created.id,
        lessonTitle: 'Past simple updated',
        category: 'Tenses',
        contentMarkdown: '# Updated',
      );
      expect(updated.title, 'Past simple updated');

      userId = 'user-b';
      repository.resetForUserScopeChange();
      expect(await repository.getPersonalGrammarLessons(), isEmpty);

      userId = 'user-a';
      repository.resetForUserScopeChange();
      expect(
        (await repository.getPersonalGrammarLesson(created.id)).title,
        'Past simple updated',
      );
      await repository.deletePersonalGrammarLesson(created.id);
      expect(await repository.getPersonalGrammarLessons(), isEmpty);
    },
  );
}
