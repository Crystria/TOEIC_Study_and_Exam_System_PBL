import 'dart:async';
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import 'learning_sync_journal.dart';

class PersonalContentCreateIntent {
  const PersonalContentCreateIntent({required this.key, required this.payload});
  final String key;
  final Map<String, dynamic> payload;

  Map<String, dynamic> toJson() => {'key': key, 'payload': payload};
  factory PersonalContentCreateIntent.fromJson(Map<String, dynamic> json) {
    final key = json['key'];
    final payload = json['payload'];
    if (key is! String || key.trim().isEmpty || payload is! Map) {
      throw const FormatException('Personal content journal entry is invalid.');
    }
    return PersonalContentCreateIntent(
      key: key,
      payload: Map<String, dynamic>.from(payload),
    );
  }
}

/// Stores only idempotency keys and request bodies so an ambiguous create can
/// be retried with exactly the same key and payload after the app restarts.
class PersonalContentJournal {
  static const _prefix = 'toeic.learning.personal_content.v1.user.';
  Future<void> _queue = Future<void>.value();

  Future<PersonalContentCreateIntent> getOrCreate({
    required String userId,
    required String operation,
    required Map<String, dynamic> payload,
  }) {
    _validate(userId, operation);
    return _serialize(() async {
      final prefs = await SharedPreferences.getInstance();
      final all = _read(prefs.getString(_key(userId)));
      final existing = all[operation];
      final encoded = jsonEncode(payload);
      if (existing != null) {
        if (jsonEncode(existing.payload) == encoded) return existing;
        throw StateError(
          'Có yêu cầu tạo dữ liệu cá nhân chưa xác định kết quả. Hãy gửi lại đúng nội dung lần trước để tránh tạo trùng.',
        );
      }
      final created = PersonalContentCreateIntent(
        key: LearningSyncJournal.createOperationId(),
        payload: Map.unmodifiable(payload),
      );
      all[operation] = created;
      await _write(prefs, userId, all);
      return created;
    });
  }

  Future<Map<String, PersonalContentCreateIntent>> readPending(String userId) {
    _validate(userId, 'read');
    return _serialize(() async {
      final prefs = await SharedPreferences.getInstance();
      return Map.unmodifiable(_read(prefs.getString(_key(userId))));
    });
  }

  Future<void> acknowledge({
    required String userId,
    required String operation,
    required String key,
  }) {
    _validate(userId, operation);
    return _serialize(() async {
      final prefs = await SharedPreferences.getInstance();
      final all = _read(prefs.getString(_key(userId)));
      final pending = all[operation];
      if (pending == null) return;
      if (pending.key != key)
        throw StateError('Personal vocabulary journal key mismatch.');
      all.remove(operation);
      await _write(prefs, userId, all);
    });
  }

  Map<String, PersonalContentCreateIntent> _read(String? raw) {
    if (raw == null || raw.isEmpty) return {};
    final decoded = jsonDecode(raw);
    if (decoded is! Map)
      throw const FormatException(
        'Personal content journal must be an object.',
      );
    return decoded.map(
      (key, value) => MapEntry(
        key.toString(),
        PersonalContentCreateIntent.fromJson(
          Map<String, dynamic>.from(value as Map),
        ),
      ),
    );
  }

  Future<void> _write(
    SharedPreferences prefs,
    String userId,
    Map<String, PersonalContentCreateIntent> values,
  ) async {
    final key = _key(userId);
    if (values.isEmpty) {
      if (prefs.containsKey(key) && !await prefs.remove(key))
        throw StateError('Could not clear personal content journal.');
      return;
    }
    final data = values.map((key, value) => MapEntry(key, value.toJson()));
    if (!await prefs.setString(key, jsonEncode(data)))
      throw StateError('Could not persist personal content journal.');
  }

  String _key(String userId) => '$_prefix${Uri.encodeComponent(userId.trim())}';
  void _validate(String userId, String operation) {
    if (userId.trim().isEmpty || operation.trim().isEmpty)
      throw ArgumentError('User and operation are required.');
  }

  Future<T> _serialize<T>(Future<T> Function() action) {
    final completer = Completer<T>();
    _queue = _queue.then((_) async {
      try {
        completer.complete(await action());
      } catch (error, stack) {
        completer.completeError(error, stack);
      }
    });
    return completer.future;
  }
}
