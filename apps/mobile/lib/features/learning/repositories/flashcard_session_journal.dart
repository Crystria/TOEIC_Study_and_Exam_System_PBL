import 'dart:async';
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../models/flashcard_session_dtos.dart';
import '../requests/flashcard_session_requests.dart';
import 'learning_sync_journal.dart';

class FlashcardSessionCreateIntent {
  const FlashcardSessionCreateIntent({
    required this.idempotencyKey,
    required this.topicId,
    required this.mode,
    required this.limit,
    this.scope = 'SHARED',
  });

  final String idempotencyKey;
  final String topicId;
  final FlashcardSessionMode mode;
  final int limit;
  final String scope;

  Map<String, dynamic> toJson() => {
    'idempotencyKey': idempotencyKey,
    'topicId': topicId,
    'mode': mode.apiValue,
    'limit': limit,
    'scope': scope,
  };

  factory FlashcardSessionCreateIntent.fromJson(Map<String, dynamic> json) {
    final limit = _readInt(json, 'limit');
    if (limit < 1 || limit > 50) {
      throw const FormatException(
        'Flashcard Session journal limit is invalid.',
      );
    }
    final scope = json['scope'] == null ? 'SHARED' : _readString(json, 'scope');
    if (!const {'SHARED', 'PERSONAL'}.contains(scope))
      throw const FormatException('Invalid Flashcard create scope.');
    return FlashcardSessionCreateIntent(
      idempotencyKey: _readString(json, 'idempotencyKey'),
      topicId: _readString(json, 'topicId'),
      mode: FlashcardSessionMode.fromApiValue(_readString(json, 'mode')),
      limit: limit,
      scope: scope,
    );
  }
}

class FlashcardSessionPointer {
  const FlashcardSessionPointer({
    required this.sessionId,
    required this.topicId,
    required this.mode,
    required this.limit,
    this.scope = 'SHARED',
  });

  final String sessionId;
  final String topicId;
  final FlashcardSessionMode mode;
  final int limit;
  final String scope;

  Map<String, dynamic> toJson() => {
    'sessionId': sessionId,
    'topicId': topicId,
    'mode': mode.apiValue,
    'limit': limit,
    'scope': scope,
  };

  factory FlashcardSessionPointer.fromJson(Map<String, dynamic> json) {
    final limit = _readInt(json, 'limit');
    if (limit < 1 || limit > 50) {
      throw const FormatException(
        'Flashcard Session pointer limit is invalid.',
      );
    }
    final scope = json['scope'] == null ? 'SHARED' : _readString(json, 'scope');
    if (!const {'SHARED', 'PERSONAL'}.contains(scope))
      throw const FormatException('Invalid Flashcard pointer scope.');
    return FlashcardSessionPointer(
      sessionId: _readString(json, 'sessionId'),
      topicId: _readString(json, 'topicId'),
      mode: FlashcardSessionMode.fromApiValue(_readString(json, 'mode')),
      limit: limit,
      scope: scope,
    );
  }
}

class FlashcardPendingSubmit {
  FlashcardPendingSubmit({required this.sessionId, required this.request});

  final String sessionId;
  final SubmitFlashcardSessionRequestDto request;

  Map<String, dynamic> toJson() => {
    'sessionId': sessionId,
    'request': request.toJson(),
  };

  factory FlashcardPendingSubmit.fromJson(Map<String, dynamic> json) {
    final requestMap = _readMap(json['request'], 'request');
    final rawReviews = requestMap['reviews'];
    final rawAnswers = requestMap['answers'];
    if (rawReviews is! List || rawAnswers is! List) {
      throw const FormatException(
        'Pending Flashcard submit payload is invalid.',
      );
    }
    final reviews = rawReviews
        .map((item) {
          final map = _readMap(item, 'review');
          return FlashcardSessionReviewRequestDto(
            vocabularyId: _readString(map, 'vocabularyId'),
            quality: _readInt(map, 'quality'),
          );
        })
        .toList(growable: false);
    final answers = rawAnswers
        .map((item) {
          final map = _readMap(item, 'answer');
          return FlashcardSessionAnswerRequestDto(
            questionId: _readString(map, 'questionId'),
            selectedOption: _readString(map, 'selectedOption'),
          );
        })
        .toList(growable: false);
    return FlashcardPendingSubmit(
      sessionId: _readString(json, 'sessionId'),
      request: SubmitFlashcardSessionRequestDto(
        operationId: _readString(requestMap, 'operationId'),
        reviews: reviews,
        answers: answers,
      ),
    );
  }
}

class FlashcardSessionJournalState {
  const FlashcardSessionJournalState({
    this.pendingCreate,
    this.activeSession,
    this.pendingSubmit,
  });

  final FlashcardSessionCreateIntent? pendingCreate;
  final FlashcardSessionPointer? activeSession;
  final FlashcardPendingSubmit? pendingSubmit;

  Map<String, dynamic> toJson() => {
    if (pendingCreate != null) 'pendingCreate': pendingCreate!.toJson(),
    if (activeSession != null) 'activeSession': activeSession!.toJson(),
    if (pendingSubmit != null) 'pendingSubmit': pendingSubmit!.toJson(),
  };

  factory FlashcardSessionJournalState.fromJson(Map<String, dynamic> json) {
    final pendingCreate = json['pendingCreate'] == null
        ? null
        : FlashcardSessionCreateIntent.fromJson(
            _readMap(json['pendingCreate'], 'pendingCreate'),
          );
    final activeSession = json['activeSession'] == null
        ? null
        : FlashcardSessionPointer.fromJson(
            _readMap(json['activeSession'], 'activeSession'),
          );
    final pendingSubmit = json['pendingSubmit'] == null
        ? null
        : FlashcardPendingSubmit.fromJson(
            _readMap(json['pendingSubmit'], 'pendingSubmit'),
          );
    if (pendingCreate != null && activeSession != null) {
      throw const FormatException(
        'Journal cannot contain pending and active sessions together.',
      );
    }
    if (pendingSubmit != null &&
        (activeSession == null ||
            pendingSubmit.sessionId != activeSession.sessionId)) {
      throw const FormatException(
        'Pending submit does not match active Flashcard Session.',
      );
    }
    return FlashcardSessionJournalState(
      pendingCreate: pendingCreate,
      activeSession: activeSession,
      pendingSubmit: pendingSubmit,
    );
  }
}

/// User-isolated durable transaction journal. It contains no vocabulary text,
/// answer key or other content snapshot; Backend remains authoritative.
class FlashcardSessionJournal {
  static const String _keyPrefix = 'toeic.learning.flashcard_session.v1.user.';
  Future<void> _queue = Future<void>.value();

  Future<FlashcardSessionJournalState> read(String userId) {
    _validateUserId(userId);
    return _serialize(() => _read(userId));
  }

  Future<FlashcardSessionCreateIntent> getOrCreatePendingCreate({
    required String userId,
    required String topicId,
    required FlashcardSessionMode mode,
    required int limit,
    String scope = 'SHARED',
  }) {
    _validateUserId(userId);
    if (!const {'SHARED', 'PERSONAL'}.contains(scope))
      throw ArgumentError.value(scope, 'scope');
    if (topicId.trim().isEmpty) throw ArgumentError.value(topicId, 'topicId');
    if (limit < 1 || limit > 50) throw ArgumentError.value(limit, 'limit');
    return _serialize(() async {
      final state = await _read(userId);
      if (state.activeSession != null) {
        throw StateError(
          'Tài khoản đang có một Flashcard Session chưa hoàn tất.',
        );
      }
      final pending = state.pendingCreate;
      if (pending != null) {
        if (pending.topicId == topicId &&
            pending.mode == mode &&
            pending.limit == limit &&
            pending.scope == scope) {
          return pending;
        }
        throw StateError(
          'Đang có yêu cầu tạo Flashcard Session chưa xác định kết quả. Hãy khôi phục yêu cầu cũ trước.',
        );
      }
      final created = FlashcardSessionCreateIntent(
        idempotencyKey: LearningSyncJournal.createOperationId(),
        topicId: topicId,
        mode: mode,
        limit: limit,
        scope: scope,
      );
      await _write(
        userId,
        FlashcardSessionJournalState(pendingCreate: created),
      );
      return created;
    });
  }

  Future<void> attachCreatedSession({
    required String userId,
    required String idempotencyKey,
    required FlashcardSessionDto session,
  }) {
    _validateUserId(userId);
    return _serialize(() async {
      final state = await _read(userId);
      final pending = state.pendingCreate;
      if (pending == null &&
          state.activeSession?.sessionId == session.sessionId)
        return;
      if (pending == null ||
          pending.idempotencyKey != idempotencyKey ||
          pending.topicId != session.topicId ||
          pending.mode != session.mode ||
          pending.scope != session.scope ||
          session.vocabularies.length > pending.limit) {
        throw StateError(
          'Created Flashcard Session does not match pending request.',
        );
      }
      await _write(
        userId,
        FlashcardSessionJournalState(
          activeSession: FlashcardSessionPointer(
            sessionId: session.sessionId,
            topicId: session.topicId,
            mode: session.mode,
            limit: pending.limit,
            scope: session.scope,
          ),
        ),
      );
    });
  }

  Future<void> clearPendingCreate({
    required String userId,
    required String idempotencyKey,
  }) {
    _validateUserId(userId);
    return _serialize(() async {
      final state = await _read(userId);
      if (state.pendingCreate == null) return;
      if (state.pendingCreate!.idempotencyKey != idempotencyKey) {
        throw StateError('Pending create key does not match.');
      }
      await _write(userId, const FlashcardSessionJournalState());
    });
  }

  Future<FlashcardPendingSubmit> getOrCreatePendingSubmit({
    required String userId,
    required String sessionId,
    required List<FlashcardSessionReviewRequestDto> reviews,
    required List<FlashcardSessionAnswerRequestDto> answers,
  }) {
    _validateUserId(userId);
    final candidate = SubmitFlashcardSessionRequestDto(
      operationId: LearningSyncJournal.createOperationId(),
      reviews: reviews,
      answers: answers,
    );
    return _serialize(() async {
      final state = await _read(userId);
      if (state.activeSession?.sessionId != sessionId) {
        throw StateError(
          'Flashcard submit does not belong to the active session.',
        );
      }
      final existing = state.pendingSubmit;
      if (existing != null) {
        final existingJson = jsonEncode(
          existing.request.toJson()..remove('operationId'),
        );
        final candidateJson = jsonEncode(
          candidate.toJson()..remove('operationId'),
        );
        if (existing.sessionId == sessionId && existingJson == candidateJson)
          return existing;
        throw StateError(
          'There is a pending submit. Its operation ID and payload must not change during retry.',
        );
      }
      final pending = FlashcardPendingSubmit(
        sessionId: sessionId,
        request: candidate,
      );
      await _write(
        userId,
        FlashcardSessionJournalState(
          activeSession: state.activeSession,
          pendingSubmit: pending,
        ),
      );
      return pending;
    });
  }

  Future<FlashcardPendingSubmit?> getPendingSubmit(
    String userId,
    String sessionId,
  ) async {
    final state = await read(userId);
    if (state.activeSession?.sessionId != sessionId) return null;
    return state.pendingSubmit;
  }

  Future<void> assertPendingSubmit({
    required String userId,
    required String sessionId,
    required SubmitFlashcardSessionRequestDto request,
  }) async {
    final pending = await getPendingSubmit(userId, sessionId);
    if (pending == null ||
        pending.request.operationId != request.operationId ||
        jsonEncode(pending.request.toJson()) != jsonEncode(request.toJson())) {
      throw StateError(
        'Submit request does not match the durable Flashcard Session journal.',
      );
    }
  }

  Future<void> clearPendingSubmit({
    required String userId,
    required String operationId,
  }) {
    _validateUserId(userId);
    return _serialize(() async {
      final state = await _read(userId);
      final pending = state.pendingSubmit;
      if (pending == null) return;
      if (pending.request.operationId != operationId) {
        throw StateError(
          'Pending Flashcard submit operation ID does not match.',
        );
      }
      await _write(
        userId,
        FlashcardSessionJournalState(activeSession: state.activeSession),
      );
    });
  }

  Future<void> clearSession({
    required String userId,
    required String sessionId,
  }) {
    _validateUserId(userId);
    return _serialize(() async {
      final state = await _read(userId);
      if (state.activeSession?.sessionId != sessionId) return;
      if (state.pendingSubmit != null) {
        throw StateError(
          'Cannot clear a Flashcard Session with a pending submit.',
        );
      }
      await _write(userId, const FlashcardSessionJournalState());
    });
  }

  Future<FlashcardSessionJournalState> _read(String userId) async {
    final preferences = await SharedPreferences.getInstance();
    final raw = preferences.getString(_storageKey(userId));
    if (raw == null || raw.isEmpty) return const FlashcardSessionJournalState();
    final decoded = jsonDecode(raw);
    if (decoded is! Map)
      throw const FormatException(
        'Flashcard Session journal must be an object.',
      );
    return FlashcardSessionJournalState.fromJson(
      Map<String, dynamic>.from(decoded),
    );
  }

  Future<void> _write(String userId, FlashcardSessionJournalState state) async {
    final preferences = await SharedPreferences.getInstance();
    final key = _storageKey(userId);
    final json = state.toJson();
    if (json.isEmpty) {
      if (preferences.containsKey(key) && !await preferences.remove(key)) {
        throw StateError('Could not clear the Flashcard Session journal.');
      }
      return;
    }
    if (!await preferences.setString(key, jsonEncode(json))) {
      throw StateError('Could not persist the Flashcard Session journal.');
    }
  }

  String _storageKey(String userId) =>
      '$_keyPrefix${Uri.encodeComponent(userId.trim())}';

  void _validateUserId(String userId) {
    if (userId.trim().isEmpty) throw ArgumentError.value(userId, 'userId');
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

String _readString(Map<String, dynamic> json, String key) {
  final value = json[key];
  if (value is! String || value.trim().isEmpty)
    throw FormatException('Invalid Flashcard journal field: $key.');
  return value.trim();
}

int _readInt(Map<String, dynamic> json, String key) {
  final value = json[key];
  if (value is! int)
    throw FormatException('Invalid Flashcard journal field: $key.');
  return value;
}

Map<String, dynamic> _readMap(Object? value, String field) {
  if (value is! Map)
    throw FormatException('Flashcard journal $field must be an object.');
  return Map<String, dynamic>.from(value);
}
