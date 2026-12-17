import '../../../core/errors/app_exception.dart';
import '../data_sources/student_vocabulary_data_source.dart';
import '../models/learning_dtos.dart';
import '../models/student_vocabulary_models.dart';
import '../requests/student_vocabulary_requests.dart';

abstract interface class StudentVocabularyRepository {
  Future<StudentVocabularyPage<StudentVocabularyTopic>> getTopics({
    StudentVocabularyPageQueryDto query = const StudentVocabularyPageQueryDto(),
  });

  Future<StudentVocabularyTopic> getTopic(String topicId);

  Future<StudentVocabularyPage<StudentVocabularyWord>> getWords({
    required String topicId,
    StudentVocabularyWordsQueryDto query =
        const StudentVocabularyWordsQueryDto(),
  });

  Future<StudentVocabularyWord> getWord({
    required String topicId,
    required String wordId,
  });

  Future<StudentVocabularyPage<StudentVocabularyTopic>> getFavoriteTopics({
    StudentVocabularyPageQueryDto query = const StudentVocabularyPageQueryDto(),
  });

  Future<StudentVocabularyPage<StudentVocabularyWord>> getFavoriteWords({
    StudentVocabularyPageQueryDto query = const StudentVocabularyPageQueryDto(),
  });

  Future<List<StudentVocabularyRecentTopic>> getRecentTopics();

  Future<void> visitTopic(String topicId);

  Future<void> markWordViewed({
    required String topicId,
    required String wordId,
  });

  Future<void> setTopicFavorite({
    required String topicId,
    required bool favorite,
  });

  Future<void> setWordFavorite({
    required String wordId,
    required bool favorite,
  });

  Future<void> hideRecentTopic(String topicId);

  void resetForUserScopeChange();
}

/// Shared mapping and account-scope guard for API and Test Data sources.
///
/// No response cache is kept here: these endpoints expose mutable per-user
/// state, so the Backend remains authoritative after each request.
class DataSourceStudentVocabularyRepository
    implements StudentVocabularyRepository {
  DataSourceStudentVocabularyRepository({
    required StudentVocabularyDataSource dataSource,
    required String? Function() currentUserId,
    this.requireAuthenticatedUser = true,
  }) : _dataSource = dataSource,
       _currentUserId = currentUserId;

  final StudentVocabularyDataSource _dataSource;
  final String? Function() _currentUserId;
  final bool requireAuthenticatedUser;

  int _scopeRevision = 0;

  @override
  void resetForUserScopeChange() {
    _scopeRevision++;
  }

  @override
  Future<StudentVocabularyPage<StudentVocabularyTopic>> getTopics({
    StudentVocabularyPageQueryDto query = const StudentVocabularyPageQueryDto(),
  }) async {
    final scope = _captureScope();
    final page = await _dataSource.listTopics(query: query);
    _ensureScope(scope);

    return _mapPage(page, (item) => item.toDomain());
  }

  @override
  Future<StudentVocabularyTopic> getTopic(String topicId) async {
    final normalizedId = _requiredId(topicId, 'topicId');
    final scope = _captureScope();
    final dto = await _dataSource.getTopic(normalizedId);
    _ensureScope(scope);

    if (dto.topicId != normalizedId) {
      throw const FormatException('Student topic ID does not match request.');
    }

    return dto.toDomain();
  }

  @override
  Future<StudentVocabularyPage<StudentVocabularyWord>> getWords({
    required String topicId,
    StudentVocabularyWordsQueryDto query =
        const StudentVocabularyWordsQueryDto(),
  }) async {
    final normalizedTopicId = _requiredId(topicId, 'topicId');
    final scope = _captureScope();

    final page = await _dataSource.listWords(
      topicId: normalizedTopicId,
      query: query,
    );

    _ensureScope(scope);

    return _mapPage(page, (item) {
      if (item.topicId != normalizedTopicId) {
        throw const FormatException(
          'Student word belongs to a different topic context.',
        );
      }

      return item.toDomain();
    });
  }

  @override
  Future<StudentVocabularyWord> getWord({
    required String topicId,
    required String wordId,
  }) async {
    final normalizedTopicId = _requiredId(topicId, 'topicId');
    final normalizedWordId = _requiredId(wordId, 'wordId');
    final scope = _captureScope();

    final dto = await _dataSource.getWord(
      topicId: normalizedTopicId,
      wordId: normalizedWordId,
    );

    _ensureScope(scope);

    if (dto.topicId != normalizedTopicId ||
        dto.vocabularyId != normalizedWordId) {
      throw const FormatException(
        'Student word identity does not match request.',
      );
    }

    return dto.toDomain();
  }

  @override
  Future<StudentVocabularyPage<StudentVocabularyTopic>> getFavoriteTopics({
    StudentVocabularyPageQueryDto query = const StudentVocabularyPageQueryDto(),
  }) async {
    final scope = _captureScope();
    final page = await _dataSource.listFavoriteTopics(query: query);
    _ensureScope(scope);

    return _mapPage(page, (item) => item.toDomain());
  }

  @override
  Future<StudentVocabularyPage<StudentVocabularyWord>> getFavoriteWords({
    StudentVocabularyPageQueryDto query = const StudentVocabularyPageQueryDto(),
  }) async {
    final scope = _captureScope();
    final page = await _dataSource.listFavoriteWords(query: query);
    _ensureScope(scope);

    return _mapPage(page, (item) => item.toDomain());
  }

  @override
  Future<List<StudentVocabularyRecentTopic>> getRecentTopics() async {
    final scope = _captureScope();
    final items = await _dataSource.getRecentTopics();
    _ensureScope(scope);

    return List.unmodifiable(items.map((item) => item.toDomain()));
  }

  @override
  Future<void> visitTopic(String topicId) async {
    final normalizedId = _requiredId(topicId, 'topicId');
    final scope = _captureScope();

    await _dataSource.visitTopic(normalizedId);
    _ensureScope(scope);
  }

  @override
  Future<void> markWordViewed({
    required String topicId,
    required String wordId,
  }) async {
    final normalizedTopicId = _requiredId(topicId, 'topicId');
    final normalizedWordId = _requiredId(wordId, 'wordId');
    final scope = _captureScope();

    await _dataSource.markWordViewed(
      topicId: normalizedTopicId,
      wordId: normalizedWordId,
    );

    _ensureScope(scope);
  }

  @override
  Future<void> setTopicFavorite({
    required String topicId,
    required bool favorite,
  }) async {
    final normalizedId = _requiredId(topicId, 'topicId');
    final scope = _captureScope();

    await _dataSource.setTopicFavorite(
      topicId: normalizedId,
      favorite: favorite,
    );

    _ensureScope(scope);
  }

  @override
  Future<void> setWordFavorite({
    required String wordId,
    required bool favorite,
  }) async {
    final normalizedId = _requiredId(wordId, 'wordId');
    final scope = _captureScope();

    await _dataSource.setWordFavorite(wordId: normalizedId, favorite: favorite);

    _ensureScope(scope);
  }

  @override
  Future<void> hideRecentTopic(String topicId) async {
    final normalizedId = _requiredId(topicId, 'topicId');
    final scope = _captureScope();

    await _dataSource.hideRecentTopic(normalizedId);
    _ensureScope(scope);
  }

  StudentVocabularyPage<T> _mapPage<TSource, T>(
    LearningPageDto<TSource> page,
    T Function(TSource item) map,
  ) {
    return StudentVocabularyPage<T>(
      items: List.unmodifiable(page.items.map(map)),
      total: page.total,
      page: page.page,
      size: page.size,
      totalPages: page.totalPages,
    );
  }

  String _requiredId(String value, String field) {
    final normalized = value.trim();

    if (normalized.isEmpty) {
      throw ArgumentError.value(value, field);
    }

    return normalized;
  }

  _StudentVocabularyScope _captureScope() {
    final rawUserId = _currentUserId()?.trim();
    final userId = rawUserId == null || rawUserId.isEmpty ? null : rawUserId;

    if (requireAuthenticatedUser && userId == null) {
      throw const AppException.unauthorized(
        message: 'Bạn cần đăng nhập để sử dụng thư viện từ vựng.',
      );
    }

    return _StudentVocabularyScope(userId: userId, revision: _scopeRevision);
  }

  void _ensureScope(_StudentVocabularyScope scope) {
    if (scope.revision != _scopeRevision ||
        _normalizedUserId() != scope.userId) {
      throw const AppException.cancelled(
        message: 'Yêu cầu đã bị hủy do tài khoản thay đổi.',
      );
    }
  }

  String? _normalizedUserId() {
    final value = _currentUserId()?.trim();

    return value == null || value.isEmpty ? null : value;
  }
}

class ApiStudentVocabularyRepository
    extends DataSourceStudentVocabularyRepository {
  ApiStudentVocabularyRepository({
    required StudentVocabularyDataSource remoteDataSource,
    required String? Function() currentUserId,
  }) : super(
         dataSource: remoteDataSource,
         currentUserId: currentUserId,
         requireAuthenticatedUser: true,
       );
}

class TestDataStudentVocabularyRepository
    extends DataSourceStudentVocabularyRepository {
  TestDataStudentVocabularyRepository({
    required StudentVocabularyDataSource testDataSource,
    required String? Function() currentUserId,
  }) : super(
         dataSource: testDataSource,
         currentUserId: currentUserId,
         requireAuthenticatedUser: false,
       );
}

class _StudentVocabularyScope {
  const _StudentVocabularyScope({required this.userId, required this.revision});

  final String? userId;
  final int revision;
}
