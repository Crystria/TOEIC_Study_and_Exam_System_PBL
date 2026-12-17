import 'dart:collection';

import '../../models/learning_dtos.dart';
import '../../models/student_vocabulary_dtos.dart';
import '../../requests/learning_request_dtos.dart';
import '../../requests/student_vocabulary_requests.dart';
import '../learning_content_data_source.dart';
import '../student_vocabulary_data_source.dart';

/// Development-only Student Vocabulary adapter.
///
/// Shared content is read from the same fixture source as LearningRepository.
/// Per-user favorites, views and recent topics are simulated in memory and are
/// intentionally not persisted or represented as production progress.
class TestDataStudentVocabularyDataSource
    implements StudentVocabularyDataSource {
  TestDataStudentVocabularyDataSource({
    required LearningContentDataSource contentDataSource,
    required String? Function() currentUserId,
  }) : _content = contentDataSource,
       _currentUserId = currentUserId;

  final LearningContentDataSource _content;
  final String? Function() _currentUserId;

  final Map<String, Set<String>> _favoriteTopicIds = {};
  final Map<String, Set<String>> _favoriteWordIds = {};
  final Map<String, Set<String>> _viewedWordIds = {};
  final Map<String, LinkedHashMap<String, _RecentTopicState>> _recent = {};

  String get _userKey {
    final value = _currentUserId()?.trim();
    return value == null || value.isEmpty ? 'anonymous' : value;
  }

  Set<String> _setFor(Map<String, Set<String>> source, String userKey) =>
      source.putIfAbsent(userKey, () => <String>{});

  LinkedHashMap<String, _RecentTopicState> _recentFor(String userKey) => _recent
      .putIfAbsent(userKey, LinkedHashMap<String, _RecentTopicState>.new);

  Future<List<LearningTopicDto>> _allTopics() async {
    final result = <LearningTopicDto>[];
    var page = 1;
    var totalPages = 1;

    while (page <= totalPages) {
      final response = await _content.listTopics(
        query: LearningPageQueryDto(page: page, size: 50),
      );

      if (response.page != page ||
          (page > 1 && response.totalPages != totalPages)) {
        throw const FormatException('Learning fixtures changed during paging.');
      }

      result.addAll(response.items);
      totalPages = response.totalPages;
      page++;

      if (page > 501) {
        throw const FormatException(
          'Learning fixture pagination limit exceeded.',
        );
      }
    }

    return result;
  }

  Future<List<LearningVocabularyDto>> _allWords({String? topicId}) async {
    final result = <LearningVocabularyDto>[];
    var page = 1;
    var totalPages = 1;

    while (page <= totalPages) {
      final response = await _content.listVocabularies(
        query: LearningPageQueryDto(page: page, size: 50, topicId: topicId),
      );

      if (response.page != page ||
          (page > 1 && response.totalPages != totalPages)) {
        throw const FormatException('Learning fixtures changed during paging.');
      }

      result.addAll(response.items);
      totalPages = response.totalPages;
      page++;

      if (page > 501) {
        throw const FormatException(
          'Learning fixture pagination limit exceeded.',
        );
      }
    }

    return result;
  }

  Future<Map<String, String>> _topicNames() async {
    final topics = await _allTopics();

    return {for (final topic in topics) topic.topicId: topic.topicName};
  }

  LearningPageDto<T> _page<T>(
    List<T> source,
    StudentVocabularyPageQueryDto query,
  ) {
    query.toQueryParameters();

    final start = (query.page - 1) * query.size;
    final items = start >= source.length
        ? <T>[]
        : source.skip(start).take(query.size).toList(growable: false);

    return LearningPageDto<T>(
      items: List.unmodifiable(items),
      total: source.length,
      page: query.page,
      size: query.size,
      totalPages: source.isEmpty ? 0 : (source.length / query.size).ceil(),
    );
  }

  StudentVocabularyTopicDto _topic(
    LearningTopicDto topic, {
    required Set<String> favorites,
  }) {
    return StudentVocabularyTopicDto(
      topicId: topic.topicId,
      topicName: topic.topicName,
      vocabularyCount: topic.vocabularyCount,
      favorite: favorites.contains(topic.topicId),
      progress: StudentVocabularyTopicProgressDto(
        total: topic.vocabularyCount,
        learned: 0,
        due: 0,
        mastered: 0,
      ),
    );
  }

  StudentVocabularyWordDto _word(
    LearningVocabularyDto word, {
    required String? topicName,
    required Set<String> favorites,
    required Set<String> viewed,
  }) {
    // The existing fixture DTO has only one legacy topicId and therefore
    // cannot authoritatively describe a many-to-many membership list.
    const List<String>? topicIds = null;
    const List<StudentVocabularyTopicMembershipDto>? topics = null;

    return StudentVocabularyWordDto(
      vocabularyId: word.vocabularyId,
      topicId: word.topicId.isEmpty ? null : word.topicId,
      topicName: topicName,
      word: word.word,
      phonetic: word.phonetic,
      partOfSpeech: word.partOfSpeech,
      definition: word.definition,
      englishDefinition: word.englishDefinition,
      example: word.example,
      audioUrl: word.audioUrl.isEmpty ? null : word.audioUrl,
      imageUrl: word.imageUrl.isEmpty ? null : word.imageUrl,
      favorite: favorites.contains(word.vocabularyId),
      viewed: viewed.contains(word.vocabularyId),
      learned: false,
      quality: null,
      topicIds: topicIds,
      topics: topics,
    );
  }

  bool _matchesStatus(StudentVocabularyStatus? status) {
    // The learning fixture has no student progress source. Unrated words are
    // represented as unlearned; other progress filters are empty.
    switch (status) {
      case null:
      case StudentVocabularyStatus.unlearned:
        return true;
      case StudentVocabularyStatus.forgot:
      case StudentVocabularyStatus.uncertain:
      case StudentVocabularyStatus.mastered:
        return false;
    }
  }

  bool _matchesKeyword(LearningVocabularyDto word, String? keyword) {
    final normalized = keyword?.trim().toLowerCase();

    if (normalized == null || normalized.isEmpty) {
      return true;
    }

    return word.word.toLowerCase().contains(normalized) ||
        word.definition.toLowerCase().contains(normalized) ||
        word.englishDefinition.toLowerCase().contains(normalized);
  }

  @override
  Future<LearningPageDto<StudentVocabularyTopicDto>> listTopics({
    required StudentVocabularyPageQueryDto query,
  }) async {
    final userKey = _userKey;
    final favorites = _setFor(_favoriteTopicIds, userKey);
    final keyword = query.keyword?.trim().toLowerCase();

    final topics = (await _allTopics())
        .where((item) {
          return keyword == null ||
              keyword.isEmpty ||
              item.topicName.toLowerCase().contains(keyword);
        })
        .map((item) => _topic(item, favorites: favorites))
        .toList();

    return _page(topics, query);
  }

  @override
  Future<StudentVocabularyTopicDto> getTopic(String topicId) async {
    final userKey = _userKey;
    final topic = await _content.getTopic(topicId);

    return _topic(topic, favorites: _setFor(_favoriteTopicIds, userKey));
  }

  @override
  Future<LearningPageDto<StudentVocabularyWordDto>> listWords({
    required String topicId,
    required StudentVocabularyWordsQueryDto query,
  }) async {
    final userKey = _userKey;
    final topics = await _allTopics();

    LearningTopicDto? topic;

    for (final candidate in topics) {
      if (candidate.topicId == topicId) {
        topic = candidate;
        break;
      }
    }

    if (topic == null) {
      throw StateError('Student vocabulary topic not found.');
    }

    final topicNames = {
      for (final item in topics) item.topicId: item.topicName,
    };

    final favorites = _setFor(_favoriteWordIds, userKey);
    final viewed = _setFor(_viewedWordIds, userKey);

    final words = (await _allWords(topicId: topicId))
        .where((item) => _matchesKeyword(item, query.keyword))
        .where((item) => _matchesStatus(query.status))
        .map(
          (item) => _word(
            item,
            topicName: topicNames[item.topicId],
            favorites: favorites,
            viewed: viewed,
          ),
        )
        .toList();

    return _page(words, query);
  }

  @override
  Future<StudentVocabularyWordDto> getWord({
    required String topicId,
    required String wordId,
  }) async {
    final userKey = _userKey;
    final words = await _allWords(topicId: topicId);

    LearningVocabularyDto? word;

    for (final candidate in words) {
      if (candidate.vocabularyId == wordId) {
        word = candidate;
        break;
      }
    }

    if (word == null) {
      throw StateError('Student vocabulary word not found.');
    }

    final names = await _topicNames();

    return _word(
      word,
      topicName: names[word.topicId],
      favorites: _setFor(_favoriteWordIds, userKey),
      viewed: _setFor(_viewedWordIds, userKey),
    );
  }

  @override
  Future<LearningPageDto<StudentVocabularyTopicDto>> listFavoriteTopics({
    required StudentVocabularyPageQueryDto query,
  }) async {
    final userKey = _userKey;
    final favorites = _setFor(_favoriteTopicIds, userKey);
    final keyword = query.keyword?.trim().toLowerCase();

    final topics = (await _allTopics())
        .where((item) => favorites.contains(item.topicId))
        .where(
          (item) =>
              keyword == null ||
              keyword.isEmpty ||
              item.topicName.toLowerCase().contains(keyword),
        )
        .map((item) => _topic(item, favorites: favorites))
        .toList();

    return _page(topics, query);
  }

  @override
  Future<LearningPageDto<StudentVocabularyWordDto>> listFavoriteWords({
    required StudentVocabularyPageQueryDto query,
  }) async {
    final userKey = _userKey;
    final favorites = _setFor(_favoriteWordIds, userKey);
    final viewed = _setFor(_viewedWordIds, userKey);
    final topicNames = await _topicNames();

    final words = (await _allWords())
        .where((item) => favorites.contains(item.vocabularyId))
        .where((item) => _matchesKeyword(item, query.keyword))
        .map(
          (item) => _word(
            item,
            topicName: topicNames[item.topicId],
            favorites: favorites,
            viewed: viewed,
          ),
        )
        .toList();

    return _page(words, query);
  }

  @override
  Future<List<StudentVocabularyRecentTopicDto>> getRecentTopics() async {
    final userKey = _userKey;
    final states = _recentFor(userKey).values.toList().reversed.take(10);
    final topics = await _allTopics();

    final topicNames = {
      for (final item in topics) item.topicId: item.topicName,
    };

    return List.unmodifiable(
      states.map((state) {
        final word = state.lastWord;

        return StudentVocabularyRecentTopicDto(
          topicId: state.topicId,
          name: topicNames[state.topicId] ?? state.topicName,
          lastWord: word == null
              ? null
              : StudentVocabularyRecentWordDto(
                  vocabularyId: word.vocabularyId,
                  word: word.word,
                ),
          resumeUnavailable: false,
        );
      }),
    );
  }

  @override
  Future<void> visitTopic(String topicId) async {
    final userKey = _userKey;
    final recent = _recentFor(userKey);
    final topic = await _content.getTopic(topicId);
    final previous = recent.remove(topicId);

    recent[topicId] = _RecentTopicState(
      topicId: topicId,
      topicName: topic.topicName,
      lastWord: previous?.lastWord,
    );

    _trimRecent(recent);
  }

  @override
  Future<void> markWordViewed({
    required String topicId,
    required String wordId,
  }) async {
    final userKey = _userKey;
    final words = await _allWords(topicId: topicId);

    LearningVocabularyDto? word;

    for (final candidate in words) {
      if (candidate.vocabularyId == wordId) {
        word = candidate;
        break;
      }
    }

    if (word == null) {
      throw StateError('Word does not belong to the topic.');
    }

    _setFor(_viewedWordIds, userKey).add(wordId);

    final topics = await _allTopics();
    LearningTopicDto? topic;

    for (final candidate in topics) {
      if (candidate.topicId == topicId) {
        topic = candidate;
        break;
      }
    }

    if (topic == null) {
      throw StateError('Student vocabulary topic not found.');
    }

    final recent = _recentFor(userKey);
    recent.remove(topicId);

    recent[topicId] = _RecentTopicState(
      topicId: topicId,
      topicName: topic.topicName,
      lastWord: StudentVocabularyRecentWordDto(
        vocabularyId: word.vocabularyId,
        word: word.word,
      ),
    );

    _trimRecent(recent);
  }

  @override
  Future<void> setTopicFavorite({
    required String topicId,
    required bool favorite,
  }) async {
    final userKey = _userKey;
    await _content.getTopic(topicId);

    final favorites = _setFor(_favoriteTopicIds, userKey);

    if (favorite) {
      favorites.add(topicId);
    } else {
      favorites.remove(topicId);
    }
  }

  @override
  Future<void> setWordFavorite({
    required String wordId,
    required bool favorite,
  }) async {
    final userKey = _userKey;
    await _content.getVocabulary(wordId);

    final favorites = _setFor(_favoriteWordIds, userKey);

    if (favorite) {
      favorites.add(wordId);
    } else {
      favorites.remove(wordId);
    }
  }

  @override
  Future<void> hideRecentTopic(String topicId) async {
    final userKey = _userKey;
    _recentFor(userKey).remove(topicId);
  }

  void _trimRecent(LinkedHashMap<String, _RecentTopicState> recent) {
    while (recent.length > 10) {
      recent.remove(recent.keys.first);
    }
  }
}

class _RecentTopicState {
  const _RecentTopicState({
    required this.topicId,
    required this.topicName,
    required this.lastWord,
  });

  final String topicId;
  final String topicName;
  final StudentVocabularyRecentWordDto? lastWord;
}
