import 'dart:async';
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

class LocalExamAnswer {
  const LocalExamAnswer({
    required this.selectedOption,
    required this.updatedAt,
  });

  final String? selectedOption;
  final DateTime updatedAt;
}

/// User-scoped unsynced answer cache. It stores only the learner's selections,
/// never the correct option or explanations. Successfully synchronized entries
/// are removed; remaining entries are merged when resuming an active Attempt.
class ExamAttemptLocalDataSource {
  static const String _readingHighlightPrefix =
      'toeic.exam.reading_highlights.v1.user.';
  static const String _reviewFlagPrefix = 'toeic.exam.review_flags.v1.user.';
  static const String _prefix = 'toeic.exam.local_drafts.v1.user.';
  static const String _attemptPrefix = 'toeic.exam.attempts.v1.user.';
  Future<void> _queue = Future<void>.value();

  Future<void> saveAnswer({
    required String userId,
    required String attemptId,
    required String questionId,
    required String? selectedOption,
  }) {
    _validate(userId, attemptId, questionId);
    if (selectedOption != null &&
        !const ['A', 'B', 'C', 'D'].contains(selectedOption)) {
      throw ArgumentError.value(selectedOption, 'selectedOption');
    }
    return _serialize(() async {
      final all = await _read(userId);
      final attempt = all.putIfAbsent(attemptId, () => <String, dynamic>{});
      attempt[questionId] = {
        'selectedOption': selectedOption,
        'updatedAt': DateTime.now().toUtc().toIso8601String(),
      };
      await _write(userId, all);
    });
  }

  Future<void> markAnswerSynced({
    required String userId,
    required String attemptId,
    required String questionId,
    required String? expectedSelectedOption,
  }) {
    _validate(userId, attemptId, questionId);
    return _serialize(() async {
      final all = await _read(userId);
      final attempt = all[attemptId];
      if (attempt == null) return;
      final raw = attempt[questionId];
      if (raw is! Map) return;
      final savedValue = raw['selectedOption'];
      if (savedValue != expectedSelectedOption) return;
      attempt.remove(questionId);
      if (attempt.isEmpty) all.remove(attemptId);
      await _write(userId, all);
    });
  }

  Future<Map<String, LocalExamAnswer>> loadUnsyncedAnswers({
    required String userId,
    required String attemptId,
  }) async {
    _validate(userId, attemptId, '_');
    await _queue;
    final all = await _read(userId);
    final rawAttempt = all[attemptId] ?? const <String, dynamic>{};
    final result = <String, LocalExamAnswer>{};
    for (final entry in rawAttempt.entries) {
      if (entry.value is! Map) continue;
      final data = Map<String, dynamic>.from(entry.value as Map);
      final selected = data['selectedOption'];
      final updatedAt = DateTime.tryParse(data['updatedAt'] as String? ?? '');
      if ((selected != null && selected is! String) || updatedAt == null) {
        continue;
      }
      if (selected is String &&
          !const ['A', 'B', 'C', 'D'].contains(selected)) {
        continue;
      }
      result[entry.key] = LocalExamAnswer(
        selectedOption: selected as String?,
        updatedAt: updatedAt.toUtc(),
      );
    }
    return Map.unmodifiable(result);
  }

  Future<Set<String>> loadReviewFlags({
    required String userId,
    required String attemptId,
  }) async {
    _validate(userId, attemptId, '_');

    await _queue;

    final preferences = await SharedPreferences.getInstance();
    final raw = preferences.getString(_reviewFlagKey(userId, attemptId));

    if (raw == null || raw.isEmpty) {
      return const {};
    }

    final decoded = jsonDecode(raw);

    if (decoded is! List) {
      throw const FormatException('Exam review flags không hợp lệ.');
    }

    final result = <String>{};

    for (final value in decoded) {
      if (value is! String) continue;

      final questionId = value.trim();

      if (questionId.isNotEmpty) {
        result.add(questionId);
      }
    }

    return Set.unmodifiable(result);
  }

  Future<void> saveReviewFlags({
    required String userId,
    required String attemptId,
    required Set<String> questionIds,
  }) {
    _validate(userId, attemptId, '_');

    final normalized = questionIds
        .map((id) => id.trim())
        .where((id) => id.isNotEmpty)
        .toSet();

    return _serialize(() async {
      final preferences = await SharedPreferences.getInstance();
      final key = _reviewFlagKey(userId, attemptId);

      if (normalized.isEmpty) {
        if (preferences.containsKey(key) && !await preferences.remove(key)) {
          throw StateError('Không thể xóa trạng thái Review Flag.');
        }

        return;
      }

      final saved = await preferences.setString(
        key,
        jsonEncode(normalized.toList()..sort()),
      );

      if (!saved) {
        throw StateError('Không thể lưu trạng thái Review Flag.');
      }
    });
  }

  String _reviewFlagKey(String userId, String attemptId) {
    return '$_reviewFlagPrefix'
        '${Uri.encodeComponent(userId.trim())}.'
        '${Uri.encodeComponent(attemptId.trim())}';
  }

  Future<Map<String, List<String>>> loadReadingHighlights({
    required String userId,
    required String attemptId,
  }) async {
    _validate(userId, attemptId, '_');

    await _queue;

    final preferences = await SharedPreferences.getInstance();
    final raw = preferences.getString(_readingHighlightsKey(userId, attemptId));

    if (raw == null || raw.isEmpty) {
      return const {};
    }

    final decoded = jsonDecode(raw);

    if (decoded is! Map) {
      throw const FormatException('Exam reading highlights không hợp lệ.');
    }

    final result = <String, List<String>>{};

    for (final entry in decoded.entries) {
      if (entry.key is! String || entry.value is! List) {
        continue;
      }

      final snippets = <String>{};

      for (final value in entry.value as List) {
        if (value is! String) continue;

        final snippet = value.trim();

        if (snippet.isNotEmpty && snippet.length <= 2000) {
          snippets.add(snippet);
        }
      }

      if (snippets.isNotEmpty) {
        result[entry.key as String] = List.unmodifiable(snippets);
      }
    }

    return Map.unmodifiable(result);
  }

  Future<void> saveReadingHighlights({
    required String userId,
    required String attemptId,
    required Map<String, List<String>> highlights,
  }) {
    _validate(userId, attemptId, '_');

    return _serialize(() async {
      final preferences = await SharedPreferences.getInstance();
      final key = _readingHighlightsKey(userId, attemptId);

      final normalized = <String, List<String>>{};

      for (final entry in highlights.entries) {
        final groupId = entry.key.trim();

        if (groupId.isEmpty) continue;

        final snippets = <String>{};

        for (final value in entry.value) {
          final snippet = value.trim();

          if (snippet.isNotEmpty && snippet.length <= 2000) {
            snippets.add(snippet);
          }
        }

        if (snippets.isNotEmpty) {
          normalized[groupId] = List.unmodifiable(snippets);
        }
      }

      if (normalized.isEmpty) {
        if (preferences.containsKey(key) && !await preferences.remove(key)) {
          throw StateError('Không thể xóa Reading Highlight đã lưu.');
        }
        return;
      }

      final saved = await preferences.setString(key, jsonEncode(normalized));

      if (!saved) {
        throw StateError('Không thể lưu Reading Highlight trên thiết bị.');
      }
    });
  }

  String _readingHighlightsKey(String userId, String attemptId) {
    return '$_readingHighlightPrefix'
        '${Uri.encodeComponent(userId.trim())}.'
        '${Uri.encodeComponent(attemptId.trim())}';
  }

  Future<void> clearAttempt({
    required String userId,
    required String attemptId,
  }) {
    _validate(userId, attemptId, '_');
    return _serialize(() async {
      final all = await _read(userId);
      all.remove(attemptId);
      await _write(userId, all);
    });
  }

  /// Returns locally persisted Test Data Attempts for the current account.
  /// Only user answers and attempt metadata are stored; answer keys remain in
  /// the Development fixture source and are never copied into local storage.
  Future<List<Map<String, dynamic>>> loadAttemptRecords({
    required String userId,
  }) async {
    _validate(userId, '_', '_');
    await _queue;
    final preferences = await SharedPreferences.getInstance();
    final raw = preferences.getString(_attemptKey(userId));
    if (raw == null || raw.isEmpty) return const [];
    final decoded = jsonDecode(raw);
    if (decoded is! List) {
      throw const FormatException('Exam attempt local records không hợp lệ.');
    }
    final records = <Map<String, dynamic>>[];
    for (final value in decoded) {
      if (value is Map) records.add(Map<String, dynamic>.from(value));
    }
    return List.unmodifiable(records);
  }

  Future<void> saveAttemptRecord({
    required String userId,
    required Map<String, dynamic> record,
  }) {
    final attemptId = record['attemptId'];
    if (attemptId is! String || attemptId.trim().isEmpty) {
      throw ArgumentError('Attempt record phải có attemptId.');
    }
    _validate(userId, attemptId, '_');
    return _serialize(() async {
      final preferences = await SharedPreferences.getInstance();
      final key = _attemptKey(userId);
      final raw = preferences.getString(key);
      final records = <Map<String, dynamic>>[];
      if (raw != null && raw.isNotEmpty) {
        final decoded = jsonDecode(raw);
        if (decoded is! List) {
          throw const FormatException(
            'Exam attempt local records không hợp lệ.',
          );
        }
        for (final value in decoded) {
          if (value is Map) records.add(Map<String, dynamic>.from(value));
        }
      }
      final index = records.indexWhere(
        (item) => item['attemptId'] == attemptId,
      );
      if (index < 0) {
        records.add(Map<String, dynamic>.from(record));
      } else {
        records[index] = Map<String, dynamic>.from(record);
      }
      final saved = await preferences.setString(key, jsonEncode(records));
      if (!saved) {
        throw StateError('Không thể lưu trạng thái lượt thi trên thiết bị.');
      }
    });
  }

  String _attemptKey(String userId) =>
      '$_attemptPrefix${Uri.encodeComponent(userId.trim())}';

  Future<Map<String, Map<String, dynamic>>> _read(String userId) async {
    final preferences = await SharedPreferences.getInstance();
    final raw = preferences.getString(_key(userId));
    if (raw == null || raw.isEmpty) return <String, Map<String, dynamic>>{};
    final decoded = jsonDecode(raw);
    if (decoded is! Map) {
      throw const FormatException('Exam local draft không hợp lệ.');
    }
    final result = <String, Map<String, dynamic>>{};
    for (final entry in decoded.entries) {
      if (entry.key is! String || entry.value is! Map) continue;
      result[entry.key as String] = Map<String, dynamic>.from(
        entry.value as Map,
      );
    }
    return result;
  }

  Future<void> _write(
    String userId,
    Map<String, Map<String, dynamic>> all,
  ) async {
    final preferences = await SharedPreferences.getInstance();
    final key = _key(userId);
    if (all.isEmpty) {
      if (preferences.containsKey(key) && !await preferences.remove(key)) {
        throw StateError('Không thể xóa bản nháp bài thi đã đồng bộ.');
      }
      return;
    }
    final saved = await preferences.setString(key, jsonEncode(all));
    if (!saved)
      throw StateError('Không thể lưu câu trả lời tạm trên thiết bị.');
  }

  String _key(String userId) => '$_prefix${Uri.encodeComponent(userId.trim())}';

  void _validate(String userId, String attemptId, String questionId) {
    if (userId.trim().isEmpty ||
        attemptId.trim().isEmpty ||
        questionId.trim().isEmpty) {
      throw ArgumentError(
        'userId, attemptId và questionId không được để trống.',
      );
    }
  }

  Future<T> _serialize<T>(Future<T> Function() operation) {
    final completer = Completer<T>();
    _queue = _queue.then((_) async {
      try {
        completer.complete(await operation());
      } catch (error, stackTrace) {
        completer.completeError(error, stackTrace);
      }
    });
    return completer.future;
  }
}
