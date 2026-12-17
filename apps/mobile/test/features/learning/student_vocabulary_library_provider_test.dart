import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/learning/models/student_vocabulary_models.dart';
import 'package:toeic_mobile/features/learning/providers/student_vocabulary_library_provider.dart';
import 'package:toeic_mobile/features/learning/repositories/student_vocabulary_repository.dart';
import 'package:toeic_mobile/features/learning/requests/student_vocabulary_requests.dart';

void main() {
  test('loads word detail and persists the viewed state', () async {
    final repository = _FakeStudentVocabularyRepository();
    final provider = StudentVocabularyLibraryProvider(repository: repository);
    addTearDown(provider.dispose);

    await provider.loadWord(topicId: 'topic-1', wordId: 'word-1');

    expect(provider.wordStatus, VocabularyLibraryLoadStatus.loaded);
    expect(provider.word?.id, 'word-1');
    expect(provider.word?.viewed, isTrue);
    expect(repository.viewedCalls, 1);
  });

  test(
    'updates the visible word favorite after Backend confirms the write',
    () async {
      final repository = _FakeStudentVocabularyRepository();
      final provider = StudentVocabularyLibraryProvider(repository: repository);
      addTearDown(provider.dispose);

      await provider.loadWord(topicId: 'topic-1', wordId: 'word-1');
      await provider.setWordFavorite(wordId: 'word-1', favorite: true);

      expect(repository.favoriteWordValue, isTrue);
      expect(provider.word?.favorite, isTrue);
    },
  );

  test(
    'passes keyword and Backend status filters to the paged word query',
    () async {
      final repository = _FakeStudentVocabularyRepository();
      final provider = StudentVocabularyLibraryProvider(repository: repository);
      addTearDown(provider.dispose);

      await provider.loadWords(
        topicId: 'topic-1',
        page: 2,
        keyword: 'allocate',
        status: StudentVocabularyStatus.uncertain,
      );

      expect(repository.lastWordsTopicId, 'topic-1');
      expect(repository.lastWordsQuery?.page, 2);
      expect(repository.lastWordsQuery?.keyword, 'allocate');
      expect(
        repository.lastWordsQuery?.status,
        StudentVocabularyStatus.uncertain,
      );
      expect(provider.wordsPage?.items.single.id, 'word-1');
    },
  );

  test(
    'clears the prior topic word page before switching topic context',
    () async {
      final repository = _FakeStudentVocabularyRepository();
      final provider = StudentVocabularyLibraryProvider(repository: repository);
      addTearDown(provider.dispose);

      await provider.loadTopic('topic-1');
      await provider.loadWords(topicId: 'topic-1');
      expect(provider.wordsPage, isNotNull);

      await provider.loadTopic('topic-2');

      expect(provider.activeTopicId, 'topic-2');
      expect(provider.wordsPage, isNull);
      expect(provider.wordsStatus, VocabularyLibraryLoadStatus.idle);
    },
  );

  test('refreshes a loaded recent list after a word is viewed', () async {
    final repository = _FakeStudentVocabularyRepository();
    final provider = StudentVocabularyLibraryProvider(repository: repository);
    addTearDown(provider.dispose);

    await provider.loadRecentTopics();
    expect(provider.recentTopics.single.lastWord, isNull);

    await provider.loadWord(topicId: 'topic-1', wordId: 'word-1');

    expect(provider.recentTopics.single.lastWord?.word, 'allocate');
  });

  test('hides a recent topic only after the repository succeeds', () async {
    final repository = _FakeStudentVocabularyRepository();
    final provider = StudentVocabularyLibraryProvider(repository: repository);
    addTearDown(provider.dispose);

    await provider.loadRecentTopics();
    expect(provider.recentTopics, hasLength(1));

    await provider.hideRecentTopic('topic-1');

    expect(repository.hiddenTopicId, 'topic-1');
    expect(provider.recentTopics, isEmpty);
  });
}

class _FakeStudentVocabularyRepository implements StudentVocabularyRepository {
  bool favoriteWordValue = false;
  int viewedCalls = 0;
  String? hiddenTopicId;
  String? lastWordsTopicId;
  StudentVocabularyWordsQueryDto? lastWordsQuery;

  StudentVocabularyWord get _word => StudentVocabularyWord(
    id: 'word-1',
    topicId: 'topic-1',
    topicName: 'Business',
    word: 'allocate',
    phonetic: '/ˈæləkeɪt/',
    partOfSpeech: 'verb',
    definition: 'phân bổ',
    englishDefinition: 'to distribute something',
    example: 'Allocate resources.',
    audioUrl: null,
    imageUrl: null,
    favorite: favoriteWordValue,
    viewed: viewedCalls > 0,
    learned: false,
    quality: null,
    topicIds: const ['topic-1'],
    topics: const [
      StudentVocabularyTopicMembership(
        topicId: 'topic-1',
        topicName: 'Business',
      ),
    ],
  );

  @override
  Future<StudentVocabularyTopic> getTopic(String topicId) async =>
      StudentVocabularyTopic(
        id: topicId,
        name: 'Topic $topicId',
        vocabularyCount: 10,
        favorite: false,
        progress: const StudentVocabularyTopicProgress(
          total: 10,
          learned: 2,
          due: 1,
          mastered: 1,
        ),
      );

  @override
  Future<StudentVocabularyPage<StudentVocabularyWord>> getWords({
    required String topicId,
    StudentVocabularyWordsQueryDto query =
        const StudentVocabularyWordsQueryDto(),
  }) async {
    lastWordsTopicId = topicId;
    lastWordsQuery = query;
    return StudentVocabularyPage<StudentVocabularyWord>(
      items: [_word],
      total: query.page == 2 ? 21 : 1,
      page: query.page,
      size: query.size,
      totalPages: query.page == 2 ? 2 : 1,
    );
  }

  @override
  Future<void> visitTopic(String topicId) async {}

  @override
  Future<StudentVocabularyWord> getWord({
    required String topicId,
    required String wordId,
  }) async => _word;

  @override
  Future<void> markWordViewed({
    required String topicId,
    required String wordId,
  }) async {
    viewedCalls++;
  }

  @override
  Future<void> setWordFavorite({
    required String wordId,
    required bool favorite,
  }) async {
    favoriteWordValue = favorite;
  }

  @override
  Future<List<StudentVocabularyRecentTopic>> getRecentTopics() async => [
    StudentVocabularyRecentTopic(
      topicId: 'topic-1',
      name: 'Business',
      lastWord: viewedCalls == 0
          ? null
          : const StudentVocabularyRecentWord(
              vocabularyId: 'word-1',
              word: 'allocate',
            ),
      resumeUnavailable: false,
    ),
  ];

  @override
  Future<void> hideRecentTopic(String topicId) async {
    hiddenTopicId = topicId;
  }

  @override
  noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
