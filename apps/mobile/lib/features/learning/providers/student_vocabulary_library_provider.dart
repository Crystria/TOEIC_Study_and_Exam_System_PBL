import 'package:flutter/foundation.dart';

import '../../../core/errors/app_exception.dart';
import '../models/student_vocabulary_models.dart';
import '../repositories/student_vocabulary_repository.dart';
import '../requests/student_vocabulary_requests.dart';

enum VocabularyLibraryLoadStatus { idle, loading, loaded, error }

/// State for the shared Student Vocabulary browser, favorites and recent list.
/// All user-owned state is read from/written to StudentVocabularyRepository.
class StudentVocabularyLibraryProvider extends ChangeNotifier {
  StudentVocabularyLibraryProvider({
    required StudentVocabularyRepository repository,
  }) : _repository = repository;

  static const int pageSize = 20;
  static const int savedPageSize = 12;

  final StudentVocabularyRepository _repository;
  int _scopeRevision = 0;
  int _topicRequest = 0;
  int _wordsRequest = 0;
  int _wordRequest = 0;
  int _favoriteTopicsRequest = 0;
  int _favoriteWordsRequest = 0;
  int _recentRequest = 0;

  VocabularyLibraryLoadStatus topicStatus = VocabularyLibraryLoadStatus.idle;
  VocabularyLibraryLoadStatus wordsStatus = VocabularyLibraryLoadStatus.idle;
  VocabularyLibraryLoadStatus wordStatus = VocabularyLibraryLoadStatus.idle;
  VocabularyLibraryLoadStatus favoriteTopicsStatus =
      VocabularyLibraryLoadStatus.idle;
  VocabularyLibraryLoadStatus favoriteWordsStatus =
      VocabularyLibraryLoadStatus.idle;
  VocabularyLibraryLoadStatus recentStatus = VocabularyLibraryLoadStatus.idle;

  StudentVocabularyTopic? topic;
  StudentVocabularyPage<StudentVocabularyWord>? wordsPage;
  StudentVocabularyWord? word;
  String? currentWordTopicId;
  StudentVocabularyPage<StudentVocabularyTopic>? favoriteTopicsPage;
  StudentVocabularyPage<StudentVocabularyWord>? favoriteWordsPage;
  List<StudentVocabularyRecentTopic> recentTopics = const [];

  String? topicError;
  String? topicVisitError;
  String? wordsError;
  String? wordError;
  String? wordViewError;
  String? favoriteTopicsError;
  String? favoriteWordsError;
  String? recentError;
  String? mutationError;

  String? activeTopicId;
  String wordsKeyword = '';
  StudentVocabularyStatus? wordsFilter;
  int wordsPageNumber = 1;
  int favoriteTopicsPageNumber = 1;
  int favoriteWordsPageNumber = 1;
  final Set<String> favoriteTopicPendingIds = <String>{};
  final Set<String> favoriteWordPendingIds = <String>{};
  final Set<String> recentPendingIds = <String>{};

  void resetForUserScopeChange() {
    _scopeRevision++;
    _topicRequest++;
    _wordsRequest++;
    _wordRequest++;
    _favoriteTopicsRequest++;
    _favoriteWordsRequest++;
    _recentRequest++;
    topicStatus = VocabularyLibraryLoadStatus.idle;
    wordsStatus = VocabularyLibraryLoadStatus.idle;
    wordStatus = VocabularyLibraryLoadStatus.idle;
    favoriteTopicsStatus = VocabularyLibraryLoadStatus.idle;
    favoriteWordsStatus = VocabularyLibraryLoadStatus.idle;
    recentStatus = VocabularyLibraryLoadStatus.idle;
    topic = null;
    wordsPage = null;
    word = null;
    currentWordTopicId = null;
    favoriteTopicsPage = null;
    favoriteWordsPage = null;
    recentTopics = const [];
    topicError = null;
    topicVisitError = null;
    wordsError = null;
    wordError = null;
    wordViewError = null;
    favoriteTopicsError = null;
    favoriteWordsError = null;
    recentError = null;
    mutationError = null;
    activeTopicId = null;
    wordsKeyword = '';
    wordsFilter = null;
    wordsPageNumber = 1;
    favoriteTopicsPageNumber = 1;
    favoriteWordsPageNumber = 1;
    favoriteTopicPendingIds.clear();
    favoriteWordPendingIds.clear();
    recentPendingIds.clear();
    notifyListeners();
  }

  Future<void> loadTopic(String topicId) async {
    final revision = _scopeRevision;
    final request = ++_topicRequest;
    if (activeTopicId != topicId) {
      // Clear the previous topic's word page before loading the new topic.
      // loadTopic runs before loadWords from the screen's initState, so the
      // reset must happen here rather than relying on loadWords to detect it.
      _wordsRequest++;
      wordsPage = null;
      wordsStatus = VocabularyLibraryLoadStatus.idle;
      wordsError = null;
      wordsKeyword = '';
      wordsFilter = null;
      wordsPageNumber = 1;
      _wordRequest++;
      word = null;
      currentWordTopicId = null;
      wordStatus = VocabularyLibraryLoadStatus.idle;
      wordError = null;
      wordViewError = null;
    }
    activeTopicId = topicId;
    topicStatus = VocabularyLibraryLoadStatus.loading;
    topicError = null;
    topicVisitError = null;
    notifyListeners();

    try {
      final result = await _repository.getTopic(topicId);
      if (!_isCurrent(revision, request, _topicRequest)) return;
      topic = result;
      topicStatus = VocabularyLibraryLoadStatus.loaded;
      notifyListeners();

      // Visit history is secondary to loading the topic. A failed visit must
      // not hide content; expose a retryable message instead.
      try {
        await _repository.visitTopic(topicId);
        if (!_isCurrent(revision, request, _topicRequest)) return;
        topicVisitError = null;
        if (recentStatus == VocabularyLibraryLoadStatus.loaded) {
          await loadRecentTopics();
          if (!_isCurrent(revision, request, _topicRequest)) return;
        }
      } catch (error) {
        if (!_isCurrent(revision, request, _topicRequest)) return;
        topicVisitError = _message(
          error,
          'Chưa lưu được lịch sử mở chủ đề. Bạn có thể thử lại.',
        );
      }
      notifyListeners();
    } catch (error) {
      if (!_isCurrent(revision, request, _topicRequest)) return;
      topicError = _message(error, 'Không thể tải chủ đề. Vui lòng thử lại.');
      topicStatus = VocabularyLibraryLoadStatus.error;
      notifyListeners();
    }
  }

  Future<void> retryTopicVisit() async {
    final id = topic?.id ?? activeTopicId;
    if (id == null) return;
    final revision = _scopeRevision;
    try {
      await _repository.visitTopic(id);
      if (revision != _scopeRevision) return;
      topicVisitError = null;
    } catch (error) {
      if (revision != _scopeRevision) return;
      topicVisitError = _message(
        error,
        'Chưa lưu được lịch sử mở chủ đề. Bạn có thể thử lại.',
      );
    }
    notifyListeners();
  }

  Future<void> loadWords({
    required String topicId,
    int page = 1,
    String? keyword,
    StudentVocabularyStatus? status,
  }) async {
    final revision = _scopeRevision;
    final request = ++_wordsRequest;
    final normalizedKeyword = (keyword ?? wordsKeyword).trim();
    final selectedStatus = status;
    if (activeTopicId != topicId) {
      wordsPage = null;
      activeTopicId = topicId;
    }
    wordsPageNumber = page < 1 ? 1 : page;
    wordsKeyword = normalizedKeyword;
    wordsFilter = selectedStatus;
    wordsStatus = VocabularyLibraryLoadStatus.loading;
    wordsError = null;
    notifyListeners();

    try {
      final result = await _repository.getWords(
        topicId: topicId,
        query: StudentVocabularyWordsQueryDto(
          page: wordsPageNumber,
          size: pageSize,
          keyword: normalizedKeyword,
          status: selectedStatus,
        ),
      );
      if (!_isCurrent(revision, request, _wordsRequest)) return;
      wordsPage = result;
      wordsStatus = VocabularyLibraryLoadStatus.loaded;
      notifyListeners();
    } catch (error) {
      if (!_isCurrent(revision, request, _wordsRequest)) return;
      wordsError = _message(
        error,
        'Không thể tải danh sách từ vựng. Vui lòng thử lại.',
      );
      wordsStatus = VocabularyLibraryLoadStatus.error;
      notifyListeners();
    }
  }

  Future<void> loadWord({
    required String topicId,
    required String wordId,
  }) async {
    final revision = _scopeRevision;
    final request = ++_wordRequest;
    currentWordTopicId = topicId;
    wordStatus = VocabularyLibraryLoadStatus.loading;
    wordError = null;
    wordViewError = null;
    notifyListeners();

    try {
      final result = await _repository.getWord(
        topicId: topicId,
        wordId: wordId,
      );
      if (!_isCurrent(revision, request, _wordRequest)) return;
      word = result;
      wordStatus = VocabularyLibraryLoadStatus.loaded;
      notifyListeners();

      try {
        await _repository.markWordViewed(topicId: topicId, wordId: wordId);
        if (!_isCurrent(revision, request, _wordRequest)) return;
        word = _copyWord(word!, viewed: true);
        wordViewError = null;
        _updateWordInPage(word!);
        if (recentStatus == VocabularyLibraryLoadStatus.loaded) {
          await loadRecentTopics();
          if (!_isCurrent(revision, request, _wordRequest)) return;
        }
      } catch (error) {
        if (!_isCurrent(revision, request, _wordRequest)) return;
        wordViewError = _message(
          error,
          'Chưa lưu được trạng thái đã xem. Bạn có thể thử lại.',
        );
      }
      notifyListeners();
    } catch (error) {
      if (!_isCurrent(revision, request, _wordRequest)) return;
      wordError = _message(
        error,
        'Không thể tải chi tiết từ vựng. Vui lòng thử lại.',
      );
      wordStatus = VocabularyLibraryLoadStatus.error;
      notifyListeners();
    }
  }

  Future<void> retryWordView() async {
    final current = word;
    final topicId = currentWordTopicId ?? current?.topicId ?? activeTopicId;
    if (current == null || topicId == null) return;
    final revision = _scopeRevision;
    try {
      await _repository.markWordViewed(topicId: topicId, wordId: current.id);
      if (revision != _scopeRevision) return;
      word = _copyWord(current, viewed: true);
      _updateWordInPage(word!);
      wordViewError = null;
      if (recentStatus == VocabularyLibraryLoadStatus.loaded) {
        await loadRecentTopics();
        if (revision != _scopeRevision) return;
      }
    } catch (error) {
      if (revision != _scopeRevision) return;
      wordViewError = _message(
        error,
        'Chưa lưu được trạng thái đã xem. Bạn có thể thử lại.',
      );
    }
    notifyListeners();
  }

  Future<void> setTopicFavorite({
    required String topicId,
    required bool favorite,
  }) async {
    if (favoriteTopicPendingIds.contains(topicId)) return;
    final revision = _scopeRevision;
    favoriteTopicPendingIds.add(topicId);
    mutationError = null;
    notifyListeners();
    try {
      await _repository.setTopicFavorite(topicId: topicId, favorite: favorite);
      if (revision != _scopeRevision) return;
      final current = topic;
      if (current?.id == topicId) {
        topic = _copyTopic(current!, favorite: favorite);
      }
      if (favoriteTopicsPage != null) {
        await loadFavoriteTopics(page: favoriteTopicsPageNumber);
      }
      mutationError = null;
    } catch (error) {
      if (revision != _scopeRevision) return;
      mutationError = _message(error, 'Không thể cập nhật yêu thích.');
      rethrow;
    } finally {
      if (revision == _scopeRevision) {
        favoriteTopicPendingIds.remove(topicId);
        notifyListeners();
      }
    }
  }

  Future<void> setWordFavorite({
    required String wordId,
    required bool favorite,
  }) async {
    if (favoriteWordPendingIds.contains(wordId)) return;
    final revision = _scopeRevision;
    favoriteWordPendingIds.add(wordId);
    mutationError = null;
    notifyListeners();
    try {
      await _repository.setWordFavorite(wordId: wordId, favorite: favorite);
      if (revision != _scopeRevision) return;
      if (word?.id == wordId) {
        word = _copyWord(word!, favorite: favorite);
      }
      final listedWord = wordsPage == null
          ? null
          : _findWord(wordId, wordsPage!);
      if (listedWord != null) {
        _updateWordInPage(_copyWord(listedWord, favorite: favorite));
      }
      if (favoriteWordsPage != null) {
        await loadFavoriteWords(page: favoriteWordsPageNumber);
      }
      mutationError = null;
    } catch (error) {
      if (revision != _scopeRevision) return;
      mutationError = _message(error, 'Không thể cập nhật yêu thích.');
      rethrow;
    } finally {
      if (revision == _scopeRevision) {
        favoriteWordPendingIds.remove(wordId);
        notifyListeners();
      }
    }
  }

  Future<void> loadFavoriteTopics({int page = 1}) async {
    final revision = _scopeRevision;
    final request = ++_favoriteTopicsRequest;
    favoriteTopicsPageNumber = page < 1 ? 1 : page;
    favoriteTopicsStatus = VocabularyLibraryLoadStatus.loading;
    favoriteTopicsError = null;
    notifyListeners();
    try {
      var result = await _repository.getFavoriteTopics(
        query: StudentVocabularyPageQueryDto(
          page: favoriteTopicsPageNumber,
          size: savedPageSize,
        ),
      );
      if (!_isCurrent(revision, request, _favoriteTopicsRequest)) return;
      if (result.items.isEmpty &&
          result.totalPages > 0 &&
          favoriteTopicsPageNumber > result.totalPages) {
        favoriteTopicsPageNumber = result.totalPages;
        result = await _repository.getFavoriteTopics(
          query: StudentVocabularyPageQueryDto(
            page: favoriteTopicsPageNumber,
            size: savedPageSize,
          ),
        );
        if (!_isCurrent(revision, request, _favoriteTopicsRequest)) return;
      }
      favoriteTopicsPage = result;
      favoriteTopicsStatus = VocabularyLibraryLoadStatus.loaded;
      notifyListeners();
    } catch (error) {
      if (!_isCurrent(revision, request, _favoriteTopicsRequest)) return;
      favoriteTopicsError = _message(error, 'Không thể tải chủ đề yêu thích.');
      favoriteTopicsStatus = VocabularyLibraryLoadStatus.error;
      notifyListeners();
    }
  }

  Future<void> loadFavoriteWords({int page = 1}) async {
    final revision = _scopeRevision;
    final request = ++_favoriteWordsRequest;
    favoriteWordsPageNumber = page < 1 ? 1 : page;
    favoriteWordsStatus = VocabularyLibraryLoadStatus.loading;
    favoriteWordsError = null;
    notifyListeners();
    try {
      var result = await _repository.getFavoriteWords(
        query: StudentVocabularyPageQueryDto(
          page: favoriteWordsPageNumber,
          size: savedPageSize,
        ),
      );
      if (!_isCurrent(revision, request, _favoriteWordsRequest)) return;
      if (result.items.isEmpty &&
          result.totalPages > 0 &&
          favoriteWordsPageNumber > result.totalPages) {
        favoriteWordsPageNumber = result.totalPages;
        result = await _repository.getFavoriteWords(
          query: StudentVocabularyPageQueryDto(
            page: favoriteWordsPageNumber,
            size: savedPageSize,
          ),
        );
        if (!_isCurrent(revision, request, _favoriteWordsRequest)) return;
      }
      favoriteWordsPage = result;
      favoriteWordsStatus = VocabularyLibraryLoadStatus.loaded;
      notifyListeners();
    } catch (error) {
      if (!_isCurrent(revision, request, _favoriteWordsRequest)) return;
      favoriteWordsError = _message(error, 'Không thể tải từ vựng yêu thích.');
      favoriteWordsStatus = VocabularyLibraryLoadStatus.error;
      notifyListeners();
    }
  }

  Future<void> loadRecentTopics() async {
    final revision = _scopeRevision;
    final request = ++_recentRequest;
    recentStatus = VocabularyLibraryLoadStatus.loading;
    recentError = null;
    notifyListeners();
    try {
      final result = await _repository.getRecentTopics();
      if (!_isCurrent(revision, request, _recentRequest)) return;
      recentTopics = List.unmodifiable(result);
      recentStatus = VocabularyLibraryLoadStatus.loaded;
      notifyListeners();
    } catch (error) {
      if (!_isCurrent(revision, request, _recentRequest)) return;
      recentError = _message(error, 'Không thể tải lịch sử xem gần đây.');
      recentStatus = VocabularyLibraryLoadStatus.error;
      notifyListeners();
    }
  }

  Future<void> hideRecentTopic(String topicId) async {
    if (recentPendingIds.contains(topicId)) return;
    final revision = _scopeRevision;
    recentPendingIds.add(topicId);
    mutationError = null;
    notifyListeners();
    try {
      await _repository.hideRecentTopic(topicId);
      if (revision != _scopeRevision) return;
      recentTopics = recentTopics
          .where((item) => item.topicId != topicId)
          .toList(growable: false);
      mutationError = null;
    } catch (error) {
      if (revision != _scopeRevision) return;
      mutationError = _message(error, 'Không thể ẩn chủ đề khỏi lịch sử.');
      rethrow;
    } finally {
      if (revision == _scopeRevision) {
        recentPendingIds.remove(topicId);
        notifyListeners();
      }
    }
  }

  StudentVocabularyWord? _findWord(
    String wordId,
    StudentVocabularyPage<StudentVocabularyWord> page,
  ) {
    for (final item in page.items) {
      if (item.id == wordId) return item;
    }
    return null;
  }

  void _updateWordInPage(StudentVocabularyWord updated) {
    final currentPage = wordsPage;
    if (currentPage == null) return;
    wordsPage = StudentVocabularyPage<StudentVocabularyWord>(
      items: currentPage.items
          .map((item) => item.id == updated.id ? updated : item)
          .toList(growable: false),
      total: currentPage.total,
      page: currentPage.page,
      size: currentPage.size,
      totalPages: currentPage.totalPages,
    );
  }

  StudentVocabularyTopic _copyTopic(
    StudentVocabularyTopic source, {
    bool? favorite,
  }) => StudentVocabularyTopic(
    id: source.id,
    name: source.name,
    vocabularyCount: source.vocabularyCount,
    favorite: favorite ?? source.favorite,
    progress: source.progress,
  );

  StudentVocabularyWord _copyWord(
    StudentVocabularyWord source, {
    bool? favorite,
    bool? viewed,
  }) => StudentVocabularyWord(
    id: source.id,
    topicId: source.topicId,
    topicName: source.topicName,
    word: source.word,
    phonetic: source.phonetic,
    partOfSpeech: source.partOfSpeech,
    definition: source.definition,
    englishDefinition: source.englishDefinition,
    example: source.example,
    audioUrl: source.audioUrl,
    imageUrl: source.imageUrl,
    favorite: favorite ?? source.favorite,
    viewed: viewed ?? source.viewed,
    learned: source.learned,
    quality: source.quality,
    topicIds: source.topicIds,
    topics: source.topics,
  );

  bool _isCurrent(int revision, int request, int latestRequest) =>
      revision == _scopeRevision && request == latestRequest;

  String _message(Object error, String fallback) =>
      error is AppException ? error.message : fallback;
}
