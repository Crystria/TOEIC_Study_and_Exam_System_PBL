import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/analytics/models/analytics_dtos.dart';

void main() {
  test(
    'parses Backend Shared/Personal breakdown, latest/best score and coverage',
    () {
      final progress = AnalyticsProgressDto.fromObject(_payload()).value;

      expect(progress.libraries?.shared.learned, 42);
      expect(progress.libraries?.shared.reviews, 90);
      expect(progress.libraries?.shared.sessions, 8);
      expect(progress.libraries?.shared.quizAccuracy, closeTo(0.8, 0.0001));
      expect(progress.libraries?.personal.learned, 12);
      expect(progress.libraries?.personal.reviews, 25);
      expect(progress.fullScores?.latest, 685);
      expect(progress.fullScores?.best, 730);
      expect(progress.historyLiveFrom, DateTime.utc(2026, 11, 1));
    },
  );

  test(
    'keeps new analytics projections optional for older compatible payloads',
    () {
      final payload = _payload()
        ..remove('libraries')
        ..remove('fullScores')
        ..remove('historyLiveFrom');

      final progress = AnalyticsProgressDto.fromObject(payload).value;

      expect(progress.libraries, isNull);
      expect(progress.fullScores, isNull);
      expect(progress.historyLiveFrom, isNull);
    },
  );

  test(
    'rejects inconsistent library quiz counters and invalid TOEIC scores',
    () {
      final invalidCounters = _payload();
      (invalidCounters['libraries'] as Map<String, dynamic>)['SHARED'] = {
        'learned': 1,
        'reviews': 1,
        'sessions': 1,
        'correct': 9,
        'total': 8,
      };
      expect(
        () => AnalyticsProgressDto.fromObject(invalidCounters),
        throwsFormatException,
      );

      final invalidScore = _payload();
      (invalidScore['fullScores'] as Map<String, dynamic>)['latest'] = 682;
      expect(
        () => AnalyticsProgressDto.fromObject(invalidScore),
        throwsFormatException,
      );
    },
  );
}

Map<String, dynamic> _payload() => {
  'timeRange': 'LAST_30_DAYS',
  'timezone': 'Asia/Ho_Chi_Minh',
  'asOf': '2026-12-17T03:00:00.000Z',
  'from': '2026-11-17T17:00:00.000Z',
  'lifetime': {
    'vocabulariesLearned': 54,
    'reviewCount': 115,
    'grammarLessonsCompleted': 7,
    'mockTestCount': 3,
    'practiceCount': 8,
    'studyDays': 20,
  },
  'inRange': {
    'vocabulariesLearned': 12,
    'reviewCount': 25,
    'grammarLessonsCompleted': 2,
    'mockTestCount': 1,
    'practiceCount': 3,
    'studyDays': 10,
  },
  'learningStreakDays': 4,
  'longestStreak': 12,
  'scoreTrend': [],
  'scoreTrendNextCursor': null,
  'predictedToeicScore': 685,
  'weakAreas': [],
  'dailyActivity': [],
  'libraries': {
    'SHARED': {
      'learned': 42,
      'reviews': 90,
      'sessions': 8,
      'correct': 40,
      'total': 50,
    },
    'PERSONAL': {
      'learned': 12,
      'reviews': 25,
      'sessions': 3,
      'correct': 9,
      'total': 12,
    },
  },
  'fullScores': {'latest': 685, 'best': 730},
  'historyLiveFrom': '2026-11-01T00:00:00.000Z',
};
