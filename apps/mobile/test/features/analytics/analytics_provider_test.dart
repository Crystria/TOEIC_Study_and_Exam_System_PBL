import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/analytics/data_sources/test_data/analytics_test_data_source.dart';
import 'package:toeic_mobile/features/analytics/models/analytics_models.dart';
import 'package:toeic_mobile/features/analytics/providers/analytics_provider.dart';
import 'package:toeic_mobile/features/analytics/repositories/test_data/test_data_analytics_repository.dart';

void main() {
  test('loads the selected range and clearly identifies demo data', () async {
    final provider = AnalyticsProvider(
      repository: TestDataAnalyticsRepository(
        testDataSource: AnalyticsTestDataSource(),
      ),
    );
    addTearDown(provider.dispose);

    await provider.load(range: AnalyticsTimeRange.last7Days);

    expect(provider.status, AnalyticsStatus.loaded);
    expect(provider.progress?.isIllustrative, isTrue);
    expect(provider.progress?.timeRange, AnalyticsTimeRange.last7Days);
    expect(provider.scores, isNotNull);
    expect(provider.practices, isNotNull);
    expect(provider.progress?.weakAreas, hasLength(7));
  });

  test('does not apply a stale response after account scope reset', () async {
    final repository = _DelayedProgressAnalyticsRepository();
    final provider = AnalyticsProvider(repository: repository);
    addTearDown(provider.dispose);

    final pendingLoad = provider.load(range: AnalyticsTimeRange.last30Days);
    provider.resetForUserScopeChange();
    repository.progressCompleter.complete(
      await AnalyticsTestDataSource().getProgress(
        AnalyticsTimeRange.last30Days,
      ),
    );
    await pendingLoad;

    expect(provider.status, AnalyticsStatus.idle);
    expect(provider.progress, isNull);
    expect(provider.scores, isNull);
    expect(provider.practices, isNull);
  });

  test('loads subsequent score-trend cursor pages and deduplicates attempts', () async {
    final repository = _PagedAnalyticsRepository();
    final provider = AnalyticsProvider(repository: repository);
    addTearDown(provider.dispose);

    await provider.load(range: AnalyticsTimeRange.last30Days);
    expect(provider.progress!.scoreTrend.map((item) => item.attemptId), ['old-1', 'old-2']);
    expect(provider.progress!.scoreTrendNextCursor, 'cursor-2');

    await provider.loadMoreScoreTrend();

    expect(repository.requestedCursors, [null, 'cursor-2']);
    expect(provider.progress!.scoreTrend.map((item) => item.attemptId), [
      'old-1', 'old-2', 'new-1',
    ]);
    expect(provider.progress!.scoreTrendNextCursor, isNull);
    expect(provider.isLoadingMoreScoreTrend, isFalse);
  });
}

class _PagedAnalyticsRepository extends TestDataAnalyticsRepository {
  _PagedAnalyticsRepository()
    : super(testDataSource: AnalyticsTestDataSource());

  final List<String?> requestedCursors = [];

  @override
  Future<AnalyticsProgress> getProgress(
    AnalyticsTimeRange range, {
    int limit = 50,
    String? cursor,
  }) async {
    requestedCursors.add(cursor);
    final base = await super.getProgress(range, limit: limit);
    final points = cursor == null
        ? [
            _trend('old-1', 10, 590),
            _trend('old-2', 20, 610),
          ]
        : [
            _trend('old-2', 20, 610),
            _trend('new-1', 30, 650),
          ];
    return AnalyticsProgress(
      timeRange: range,
      timezone: base.timezone,
      asOf: base.asOf,
      from: base.from,
      lifetime: base.lifetime,
      inRange: base.inRange,
      learningStreakDays: base.learningStreakDays,
      longestStreak: base.longestStreak,
      scoreTrend: points,
      scoreTrendNextCursor: cursor == null ? 'cursor-2' : null,
      predictedToeicScore: base.predictedToeicScore,
      weakAreas: base.weakAreas,
      dailyActivity: base.dailyActivity,
      updatedAt: base.updatedAt,
      dailyActivityTruncated: base.dailyActivityTruncated,
      isIllustrative: base.isIllustrative,
      libraries: base.libraries,
      fullScores: base.fullScores,
      historyLiveFrom: base.historyLiveFrom,
    );
  }
}

AnalyticsScoreTrendPoint _trend(String id, int day, int score) =>
    AnalyticsScoreTrendPoint(
      attemptId: id,
      completedAt: DateTime.utc(2026, 12, day),
      scoreListening: score ~/ 2,
      scoreReading: score ~/ 2,
      totalScore: score,
    );

class _DelayedProgressAnalyticsRepository extends TestDataAnalyticsRepository {
  _DelayedProgressAnalyticsRepository()
    : super(testDataSource: AnalyticsTestDataSource());

  final Completer<AnalyticsProgress> progressCompleter =
      Completer<AnalyticsProgress>();

  @override
  Future<AnalyticsProgress> getProgress(
    AnalyticsTimeRange range, {
    int limit = 50,
    String? cursor,
  }) {
    return progressCompleter.future;
  }
}
