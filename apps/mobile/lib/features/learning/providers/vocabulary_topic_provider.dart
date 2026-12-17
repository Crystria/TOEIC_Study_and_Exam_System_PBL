// ignore_for_file: prefer_initializing_formals
import 'package:flutter/foundation.dart';

import '../models/learning_progress.dart';
import '../models/student_vocabulary_models.dart';
import '../repositories/learning_local_state_repository.dart';
import '../repositories/learning_repository.dart';
import '../repositories/student_vocabulary_repository.dart';
import '../requests/student_vocabulary_requests.dart';

class TopicSummary {
  const TopicSummary({
    required this.id,
    required this.name,
    required this.learned,
    required this.total,
    this.due = 0,
    this.mastered = 0,
    this.favorite = false,
  });

  final String id;
  final String name;
  final int learned;
  final int total;
  final int due;
  final int mastered;
  final bool favorite;
}

class TodayVocabularyPreview {
  const TodayVocabularyPreview({required this.word, required this.meaning});

  final String word;
  final String meaning;
}

enum TopicsStatus { idle, loading, loaded, error }

enum TopicSortField { due, learned, mastered }

class VocabularyTopicsProvider extends ChangeNotifier {
  VocabularyTopicsProvider({
    required LearningRepository repository,
    required StudentVocabularyRepository studentVocabularyRepository,
    required LearningLocalStateRepository localStateRepository,
  }) : _repository = repository,
       _studentVocabularyRepository = studentVocabularyRepository,
       _localStateRepository = localStateRepository;

  static const int topicPageSize = 20;
  static const int _apiPageSize = 50;
  static const int _maximumApiPages = 500;

  final LearningRepository _repository;
  final StudentVocabularyRepository _studentVocabularyRepository;
  final LearningLocalStateRepository _localStateRepository;
  Future<void>? _initialization;
  int _scopeRevision = 0;
  int _topicRequestRevision = 0;

  TopicsStatus status = TopicsStatus.idle;
  List<TopicSummary> topics = const [];
  String topicKeyword = '';
  TopicSortField topicSortField = TopicSortField.due;
  bool topicSortAscending = false;
  int topicPage = 1;

  int dailyLearned = 0;
  int dailyGoal = LearningVocabularyProgress.defaultDailyGoal;
  bool remindEnabled = true;
  bool hasUnassignedLegacyProgress = false;
  bool isImportingLegacyProgress = false;
  int dueForReview = 0;
  int totalLearnedWords = 0;

  int reviewCount = 0;
  int newCount = 0;
  int estimateMinutes = 0;
  List<TodayVocabularyPreview> todayPreview = const [];

  String? errorMessage;
  String? persistenceError;

  double get dailyProgress {
    if (dailyGoal <= 0) return 0;
    return (dailyLearned / dailyGoal).clamp(0.0, 1.0).toDouble();
  }

  bool get dailyGoalCompleted => dailyLearned >= dailyGoal;

  int get topicTotalPages =>
      topics.isEmpty ? 1 : (topics.length / topicPageSize).ceil();

  List<TopicSummary> get sortedTopics {
    final indexed = topics.indexed.toList(growable: false);
    indexed.sort((left, right) {
      final a = left.$2;
      final b = right.$2;
      int compareMetric(int x, int y) =>
          topicSortAscending ? x.compareTo(y) : y.compareTo(x);
      final selected = switch (topicSortField) {
        TopicSortField.due => compareMetric(a.due, b.due),
        TopicSortField.learned => compareMetric(a.learned, b.learned),
        TopicSortField.mastered => compareMetric(a.mastered, b.mastered),
      };
      if (selected != 0) return selected;
      final due = b.due.compareTo(a.due);
      if (due != 0) return due;
      final learned = b.learned.compareTo(a.learned);
      if (learned != 0) return learned;
      final mastered = b.mastered.compareTo(a.mastered);
      if (mastered != 0) return mastered;
      // The Student Vocabulary API returns topics in name/ID order. Preserve
      // that deterministic order for ties, matching the Web implementation.
      return left.$1.compareTo(right.$1);
    });
    return indexed.map((entry) => entry.$2).toList(growable: false);
  }

  List<TopicSummary> get visibleTopics {
    final ordered = sortedTopics;
    final start = (topicPage - 1) * topicPageSize;
    if (start >= ordered.length) return const [];
    return ordered.skip(start).take(topicPageSize).toList(growable: false);
  }

  Future<void> initialize() {
    return _initialization ??= _refreshProgressFromRepository();
  }

  Future<void> _refreshProgressFromRepository() async {
    final revision = _scopeRevision;
    try {
      final snapshot = await _localStateRepository.getVocabularyProgress();
      if (revision != _scopeRevision) return;
      _applyProgress(snapshot);
      persistenceError = null;
    } catch (_) {
      if (revision != _scopeRevision) return;
      persistenceError = 'Không thể đọc tiến trình đã lưu.';
    }
    if (revision == _scopeRevision) notifyListeners();
  }

  void resetForUserScopeChange() {
    _scopeRevision++;
    _topicRequestRevision++;
    _initialization = null;
    status = TopicsStatus.idle;
    topics = const [];
    topicKeyword = '';
    topicPage = 1;
    dailyLearned = 0;
    dailyGoal = LearningVocabularyProgress.defaultDailyGoal;
    remindEnabled = true;
    hasUnassignedLegacyProgress = false;
    isImportingLegacyProgress = false;
    totalLearnedWords = 0;
    errorMessage = null;
    persistenceError = null;
    dueForReview = 0;
    reviewCount = 0;
    newCount = 0;
    estimateMinutes = 0;
    todayPreview = const [];
    notifyListeners();
  }

  void _applyProgress(LearningVocabularyProgress snapshot) {
    dailyGoal = snapshot.dailyGoal;
    remindEnabled = snapshot.remindEnabled;
    dailyLearned = snapshot.todayWords.length;
    _updateStudyEstimate();
  }

  void _updateStudyEstimate() {
    reviewCount = (dailyGoal * 0.75).round();
    newCount = dailyGoal - reviewCount;
    estimateMinutes = (dailyGoal * 0.6).ceil();
  }

  /// Refreshes only the device-local daily-goal snapshot.
  /// Use this after a Flashcard Session review; Backend topic/due refreshes are
  /// intentionally kept out of the per-card path.
  Future<void> refreshLocalProgress() async {
    final revision = _scopeRevision;
    try {
      final snapshot = await _localStateRepository.getVocabularyProgress();
      if (revision != _scopeRevision) return;
      _applyProgress(snapshot);
      persistenceError = null;
    } catch (_) {
      if (revision != _scopeRevision) return;
      persistenceError = 'Không thể đọc tiến trình học đã lưu.';
    }
    if (revision == _scopeRevision) notifyListeners();
  }

  Future<void> refreshProgress() async {
    final revision = _scopeRevision;
    final requestRevision = ++_topicRequestRevision;
    try {
      final snapshot = await _localStateRepository.getVocabularyProgress();
      if (revision != _scopeRevision) return;
      _applyProgress(snapshot);
      persistenceError = null;
    } catch (_) {
      if (revision != _scopeRevision) return;
      persistenceError = 'Không thể đọc tiến trình học đã lưu.';
    }

    // Per-topic progress comes from Student Vocabulary, not from local records
    // grouped by their legacy, single topicId. A word may belong to more than
    // one topic, so local grouping would under/over-count topic progress.
    try {
      await _reloadStudentTopics(
        revision: revision,
        requestRevision: requestRevision,
      );
      if (revision == _scopeRevision &&
          requestRevision == _topicRequestRevision &&
          status == TopicsStatus.loading) {
        status = TopicsStatus.loaded;
      }
    } catch (_) {
      if (revision != _scopeRevision) return;
      persistenceError = 'Không thể đồng bộ tiến độ chủ đề từ máy chủ.';
    }

    try {
      await _refreshRepositorySummary(revision);
    } catch (_) {
      if (revision != _scopeRevision) return;
      persistenceError = 'Không thể đồng bộ thống kê ôn tập.';
    }

    if (revision == _scopeRevision) notifyListeners();
  }

  Future<void> refreshLegacyProgressStatus() async {
    final revision = _scopeRevision;
    try {
      final hasLegacyData = await _localStateRepository
          .hasUnassignedLegacyProgress();
      if (revision != _scopeRevision) return;
      hasUnassignedLegacyProgress = hasLegacyData;
    } catch (_) {
      if (revision != _scopeRevision) return;
      persistenceError = 'Không thể kiểm tra dữ liệu học từ phiên bản cũ.';
    }
    if (revision == _scopeRevision) notifyListeners();
  }

  Future<void> importLegacyProgress({required bool confirmOwnership}) async {
    if (isImportingLegacyProgress) return;
    final revision = _scopeRevision;
    isImportingLegacyProgress = true;
    notifyListeners();
    try {
      final snapshot = await _localStateRepository
          .importUnassignedLegacyProgress(confirmOwnership: confirmOwnership);
      if (revision != _scopeRevision) return;
      _applyProgress(snapshot);
      hasUnassignedLegacyProgress = false;
      persistenceError = null;
    } finally {
      if (revision == _scopeRevision) {
        isImportingLegacyProgress = false;
        notifyListeners();
      }
    }
  }

  Future<void> setDailyGoal(int value) async {
    if (value < 5 || value > 100 || value % 5 != 0) return;
    final revision = _scopeRevision;
    final snapshot = await _localStateRepository.saveDailyGoal(value);
    if (revision != _scopeRevision) return;
    _applyProgress(snapshot);
    notifyListeners();
  }

  Future<void> saveReviewSettings({
    required int dailyGoal,
    required bool remindEnabled,
  }) async {
    if (dailyGoal < 5 || dailyGoal > 100 || dailyGoal % 5 != 0) return;
    final revision = _scopeRevision;
    final snapshot = await _localStateRepository.saveReviewSettings(
      dailyGoal: dailyGoal,
      remindEnabled: remindEnabled,
    );
    if (revision != _scopeRevision) return;
    _applyProgress(snapshot);
    notifyListeners();
  }

  Future<void> loadTopics({String? keyword}) async {
    if (keyword != null) {
      topicKeyword = keyword.trim();
      topicPage = 1;
    }
    final revision = _scopeRevision;
    final requestRevision = ++_topicRequestRevision;
    await initialize();
    if (!_isCurrentTopicRequest(revision, requestRevision)) return;

    status = TopicsStatus.loading;
    errorMessage = null;
    notifyListeners();

    try {
      await _reloadStudentTopics(
        revision: revision,
        requestRevision: requestRevision,
      );
      if (!_isCurrentTopicRequest(revision, requestRevision)) return;
      try {
        await _refreshRepositorySummary(revision);
      } catch (_) {
        if (!_isCurrentTopicRequest(revision, requestRevision)) return;
        persistenceError = 'Không thể đồng bộ thống kê ôn tập.';
      }
      status = TopicsStatus.loaded;
    } catch (_) {
      if (!_isCurrentTopicRequest(revision, requestRevision)) return;
      errorMessage = 'Không thể tải danh sách chủ đề. Vui lòng thử lại.';
      status = TopicsStatus.error;
    }

    if (_isCurrentTopicRequest(revision, requestRevision)) notifyListeners();
  }

  Future<void> searchTopics(String keyword) => loadTopics(keyword: keyword);

  void setTopicSortField(TopicSortField value) {
    if (topicSortField == value) return;
    topicSortField = value;
    topicPage = 1;
    notifyListeners();
  }

  void toggleTopicSortDirection() {
    topicSortAscending = !topicSortAscending;
    topicPage = 1;
    notifyListeners();
  }

  void setTopicPage(int value) {
    final page = value.clamp(1, topicTotalPages).toInt();
    if (page == topicPage) return;
    topicPage = page;
    notifyListeners();
  }

  Future<void> setTopicFavorite({
    required String topicId,
    required bool favorite,
  }) async {
    final revision = _scopeRevision;
    await _studentVocabularyRepository.setTopicFavorite(
      topicId: topicId,
      favorite: favorite,
    );
    if (revision != _scopeRevision) return;
    topics = topics
        .map(
          (topic) => topic.id == topicId
              ? TopicSummary(
                  id: topic.id,
                  name: topic.name,
                  learned: topic.learned,
                  total: topic.total,
                  due: topic.due,
                  mastered: topic.mastered,
                  favorite: favorite,
                )
              : topic,
        )
        .toList(growable: false);
    notifyListeners();
  }

  Future<void> _reloadStudentTopics({
    required int revision,
    int? requestRevision,
  }) async {
    final items = await _fetchAllStudentTopics(topicKeyword);
    if (revision != _scopeRevision) return;
    if (requestRevision != null && requestRevision != _topicRequestRevision) {
      return;
    }
    topics = items
        .map(
          (item) => TopicSummary(
            id: item.id,
            name: item.name,
            learned: item.progress.learned,
            total: item.progress.total,
            due: item.progress.due,
            mastered: item.progress.mastered,
            favorite: item.favorite,
          ),
        )
        .toList(growable: false);
    topicPage = topicPage.clamp(1, topicTotalPages).toInt();
  }

  Future<List<StudentVocabularyTopic>> _fetchAllStudentTopics(
    String keyword,
  ) async {
    final first = await _studentVocabularyRepository.getTopics(
      query: StudentVocabularyPageQueryDto(
        page: 1,
        size: _apiPageSize,
        keyword: keyword,
      ),
    );
    if (first.page != 1 || first.size != _apiPageSize) {
      throw const FormatException('Student Vocabulary pagination is invalid.');
    }

    // Calculate the number of pages from total/size, as the Web client does.
    // The API may represent an empty result as either zero or one page.
    final expectedPages = first.total == 0
        ? 0
        : (first.total / first.size).ceil();
    if (expectedPages > _maximumApiPages) {
      throw const FormatException(
        'Student Vocabulary pagination exceeded the safety limit.',
      );
    }

    final items = <StudentVocabularyTopic>[...first.items];
    for (var page = 2; page <= expectedPages; page++) {
      if (page > _maximumApiPages) {
        throw const FormatException(
          'Student Vocabulary pagination exceeded the safety limit.',
        );
      }
      final next = await _studentVocabularyRepository.getTopics(
        query: StudentVocabularyPageQueryDto(
          page: page,
          size: _apiPageSize,
          keyword: keyword,
        ),
      );
      if (next.total != first.total ||
          next.page != page ||
          next.size != first.size) {
        throw const FormatException(
          'Student Vocabulary changed while pagination was in progress.',
        );
      }
      items.addAll(next.items);
    }

    if (items.length != first.total ||
        items.map((item) => item.id).toSet().length != first.total) {
      throw const FormatException(
        'Student Vocabulary pagination contains missing or duplicate topics.',
      );
    }
    return List.unmodifiable(items);
  }

  Future<void> _refreshRepositorySummary(int revision) async {
    final summary = await _repository.getProgressSummary();
    if (revision != _scopeRevision) return;

    // Global totals and due counts are Backend-owned. Daily goal remains a
    // device-local motivation feature until Web exposes a synchronized goal.
    totalLearnedWords = summary.vocabulariesLearned;
    dueForReview = summary.dueVocabularies;
    _updateStudyEstimate();

    final preview = await _repository.getDueVocabularyPreview(limit: 2);
    if (revision != _scopeRevision) return;
    todayPreview = preview
        .map(
          (item) => TodayVocabularyPreview(
            word: item.vocabulary.word,
            meaning: item.vocabulary.definition,
          ),
        )
        .toList(growable: false);
  }

  bool _isCurrentTopicRequest(int revision, int requestRevision) =>
      revision == _scopeRevision && requestRevision == _topicRequestRevision;
}
