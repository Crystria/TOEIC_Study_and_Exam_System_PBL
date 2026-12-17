import '../../../core/errors/app_exception.dart';
import '../data_sources/analytics_data_source.dart';
import '../models/analytics_models.dart';

/// Analytics feature contract consumed by Providers and other features.
abstract interface class AnalyticsRepository {
  Future<AnalyticsProgress> getProgress(AnalyticsTimeRange range);

  Future<AnalyticsHistoryPage> getScores({int page = 1, int size = 20});

  Future<AnalyticsHistoryPage> getPractices({int page = 1, int size = 20});

  Future<AnalyticsStreak> getStreak();

  Future<AnalyticsPrediction> getPrediction();

  Future<AnalyticsWeakAreaSummary> getWeakAreas();

  void resetForUserScopeChange();
}

/// Backend-backed repository.
///
/// User identity is bound to the authenticated session and is never sent
/// as a query parameter. The Backend derives it from the JWT subject.
class ApiAnalyticsRepository implements AnalyticsRepository {
  ApiAnalyticsRepository({
    required AnalyticsDataSource remoteDataSource,
    required String? Function() currentUserId,
  }) : _remote = remoteDataSource,
       _currentUserId = currentUserId;

  final AnalyticsDataSource _remote;
  final String? Function() _currentUserId;

  int _scopeRevision = 0;

  @override
  void resetForUserScopeChange() {
    _scopeRevision++;
  }

  /// Retrieves Analytics progress for the selected time range.
  ///
  /// The current repository contract only accepts [range].
  /// Progress score-trend pagination (limit/cursor) is handled by the
  /// Analytics API service and is not exposed through this method yet.
  @override
  Future<AnalyticsProgress> getProgress(AnalyticsTimeRange range) {
    return _runScoped(() => _remote.getProgress(range));
  }

  /// Retrieves paginated Full Mock Test scores.
  ///
  /// Validates pagination before calling the data source.
  @override
  Future<AnalyticsHistoryPage> getScores({int page = 1, int size = 20}) async {
    _validatePage(page, size);

    return _runScoped(() => _remote.getScores(page: page, size: size));
  }

  /// Retrieves paginated Part Practice results.
  ///
  /// Validates pagination before calling the data source.
  @override
  Future<AnalyticsHistoryPage> getPractices({
    int page = 1,
    int size = 20,
  }) async {
    _validatePage(page, size);

    return _runScoped(() => _remote.getPractices(page: page, size: size));
  }

  @override
  Future<AnalyticsStreak> getStreak() {
    return _runScoped(_remote.getStreak);
  }

  @override
  Future<AnalyticsPrediction> getPrediction() {
    return _runScoped(_remote.getPrediction);
  }

  @override
  Future<AnalyticsWeakAreaSummary> getWeakAreas() {
    return _runScoped(_remote.getWeakAreas);
  }

  /// Executes an operation within the current authenticated user scope.
  ///
  /// A response is discarded if the active account changes while the
  /// request is in progress.
  Future<T> _runScoped<T>(Future<T> Function() operation) async {
    final scope = _captureScope();

    final value = await operation();

    _ensureScope(scope);

    return value;
  }

  /// Captures the current user identity and scope revision.
  _AnalyticsScope _captureScope() {
    final userId = _currentUserId()?.trim();

    if (userId == null || userId.isEmpty) {
      throw const AppException.unauthorized(
        message: 'Bạn cần đăng nhập để xem thống kê học tập.',
      );
    }

    return _AnalyticsScope(userId: userId, revision: _scopeRevision);
  }

  /// Ensures that the response still belongs to the active account.
  void _ensureScope(_AnalyticsScope scope) {
    if (scope.revision != _scopeRevision ||
        _currentUserId()?.trim() != scope.userId) {
      throw const AppException.cancelled(
        message: 'Yêu cầu thống kê đã bị hủy do tài khoản thay đổi.',
      );
    }
  }

  /// Validates page-based Analytics pagination.
  ///
  /// Backend constraints:
  /// - page >= 1
  /// - size >= 1
  /// - size <= 50
  static void _validatePage(int page, int size) {
    if (page < 1 || size < 1 || size > 50) {
      throw ArgumentError('Analytics yêu cầu page >= 1 và size từ 1 đến 50.');
    }
  }
}

/// Snapshot of the authenticated user scope when a request starts.
class _AnalyticsScope {
  const _AnalyticsScope({required this.userId, required this.revision});

  final String userId;
  final int revision;
}
