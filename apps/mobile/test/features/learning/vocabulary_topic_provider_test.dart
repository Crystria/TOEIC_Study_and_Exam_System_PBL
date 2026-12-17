import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:toeic_mobile/core/storage/grammar_progress_storage.dart';
import 'package:toeic_mobile/core/storage/vocabulary_progress_storage.dart';
import 'package:toeic_mobile/features/learning/data_sources/local/learning_local_data_source.dart';
import 'package:toeic_mobile/features/learning/models/learning_models.dart';
import 'package:toeic_mobile/features/learning/models/student_vocabulary_models.dart';
import 'package:toeic_mobile/features/learning/providers/vocabulary_topic_provider.dart';
import 'package:toeic_mobile/features/learning/repositories/learning_local_state_repository.dart';
import 'package:toeic_mobile/features/learning/repositories/learning_repository.dart';
import 'package:toeic_mobile/features/learning/repositories/student_vocabulary_repository.dart';
import 'package:toeic_mobile/features/learning/requests/student_vocabulary_requests.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  test(
    'uses Backend topic progress instead of grouping local words by topicId',
    () async {
      final studentRepository = _FakeStudentVocabularyRepository([
        _topic('topic-a', learned: 7, due: 3, mastered: 2),
        _topic('topic-b', learned: 2, due: 8, mastered: 1),
      ]);
      final provider = VocabularyTopicsProvider(
        repository: _FakeLearningRepository(),
        studentVocabularyRepository: studentRepository,
        localStateRepository: _createLocalStateRepository(),
      );
      addTearDown(provider.dispose);

      await provider.loadTopics();

      expect(provider.status, TopicsStatus.loaded);
      expect(provider.topics, hasLength(2));
      expect(provider.topics.first.id, 'topic-a');
      expect(provider.topics.first.learned, 7);
      expect(provider.topics.first.due, 3);
      expect(provider.topics.first.mastered, 2);
      expect(provider.totalLearnedWords, 12);
    },
  );

  test(
    'sorts all loaded topics by selected metric with deterministic ties',
    () async {
      final studentRepository = _FakeStudentVocabularyRepository([
        _topic('topic-a', learned: 4, due: 5, mastered: 2),
        _topic('topic-b', learned: 2, due: 9, mastered: 1),
        _topic('topic-c', learned: 8, due: 5, mastered: 2),
      ]);
      final provider = VocabularyTopicsProvider(
        repository: _FakeLearningRepository(),
        studentVocabularyRepository: studentRepository,
        localStateRepository: _createLocalStateRepository(),
      );
      addTearDown(provider.dispose);

      await provider.loadTopics();
      provider.setTopicSortField(TopicSortField.due);

      // Due is the selected metric. The equal-due rows are then prioritized by
      // learned count, matching the Web implementation.
      expect(provider.sortedTopics.map((topic) => topic.id), [
        'topic-b',
        'topic-c',
        'topic-a',
      ]);

      provider.setTopicSortField(TopicSortField.mastered);
      expect(provider.sortedTopics.first.id, 'topic-c');
      provider.toggleTopicSortDirection();
      expect(provider.sortedTopics.first.id, 'topic-b');
    },
  );

  test('search sends the keyword to the Student Vocabulary API', () async {
    final studentRepository = _FakeStudentVocabularyRepository([
      _topic('topic-a', learned: 1, due: 0, mastered: 0),
    ]);
    final provider = VocabularyTopicsProvider(
      repository: _FakeLearningRepository(),
      studentVocabularyRepository: studentRepository,
      localStateRepository: _createLocalStateRepository(),
    );
    addTearDown(provider.dispose);

    await provider.searchTopics('topic');

    expect(studentRepository.lastQuery?.keyword, 'topic');
    expect(provider.topicKeyword, 'topic');
    expect(provider.topics, hasLength(1));
  });
}

StudentVocabularyTopic _topic(
  String id, {
  required int learned,
  required int due,
  required int mastered,
}) => StudentVocabularyTopic(
  id: id,
  name: id,
  vocabularyCount: 10,
  favorite: false,
  progress: StudentVocabularyTopicProgress(
    total: 10,
    learned: learned,
    due: due,
    mastered: mastered,
  ),
);

class _FakeStudentVocabularyRepository implements StudentVocabularyRepository {
  _FakeStudentVocabularyRepository(this.topics);

  final List<StudentVocabularyTopic> topics;
  StudentVocabularyPageQueryDto? lastQuery;

  @override
  Future<StudentVocabularyPage<StudentVocabularyTopic>> getTopics({
    StudentVocabularyPageQueryDto query = const StudentVocabularyPageQueryDto(),
  }) async {
    lastQuery = query;
    final keyword = query.keyword?.trim().toLowerCase();
    final filtered = topics
        .where(
          (topic) =>
              keyword == null || topic.name.toLowerCase().contains(keyword),
        )
        .toList(growable: false);
    final start = (query.page - 1) * query.size;
    final items = start >= filtered.length
        ? const <StudentVocabularyTopic>[]
        : filtered.skip(start).take(query.size).toList(growable: false);
    return StudentVocabularyPage<StudentVocabularyTopic>(
      items: items,
      total: filtered.length,
      page: query.page,
      size: query.size,
      totalPages: filtered.isEmpty ? 0 : (filtered.length / query.size).ceil(),
    );
  }

  @override
  Future<void> setTopicFavorite({
    required String topicId,
    required bool favorite,
  }) async {}

  @override
  noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeLearningRepository implements LearningRepository {
  @override
  Future<LearningProgressSummary> getProgressSummary() async =>
      const LearningProgressSummary(
        reviewedVocabularies: 20,
        vocabulariesLearned: 12,
        dueVocabularies: 6,
        grammarLessonsCompleted: 0,
        sessionsCompleted: 0,
      );

  @override
  Future<List<DueLearningVocabulary>> getDueVocabularyPreview({
    String? topicId,
    int limit = 2,
  }) async => const [];

  @override
  noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

LearningLocalStateRepository _createLocalStateRepository() {
  const userId = 'qa-user';
  final localDataSource = SharedPreferencesLearningLocalDataSource(
    vocabularyStorage: VocabularyProgressStorage()..bindUser(userId),
    grammarStorage: GrammarProgressStorage(),
  );
  return ScopedLearningLocalStateRepository(
    localDataSource: localDataSource,
    currentUserId: () => userId,
  );
}
