import 'package:flutter/foundation.dart';

import '../../../core/errors/app_exception.dart';
import '../models/grammar_lesson.dart';
import '../repositories/learning_repository.dart';

enum PersonalGrammarFetchStatus { idle, loading, loaded, error }

class PersonalGrammarProvider extends ChangeNotifier {
  PersonalGrammarProvider({
    required LearningRepository repository,
    required String? Function() currentUserId,
  }) : _repository = repository,
       _currentUserId = currentUserId;

  final LearningRepository _repository;
  final String? Function() _currentUserId;

  PersonalGrammarFetchStatus status = PersonalGrammarFetchStatus.idle;

  List<GrammarLesson> _lessons = const [];

  String? errorMessage;
  bool isSaving = false;
  String? deletingId;

  int _scopeRevision = 0;

  List<GrammarLesson> get lessons => List.unmodifiable(_lessons);

  int get totalCount => _lessons.length;

  Future<void> loadLessons({bool forceRefresh = false}) async {
    if (status == PersonalGrammarFetchStatus.loading) return;

    if (status == PersonalGrammarFetchStatus.loaded && !forceRefresh) {
      return;
    }

    final revision = _scopeRevision;
    final userId = _currentUserId()?.trim();

    if (userId == null || userId.isEmpty) {
      status = PersonalGrammarFetchStatus.error;
      errorMessage = 'Bạn cần đăng nhập để xem bài ngữ pháp cá nhân.';
      notifyListeners();
      return;
    }

    status = PersonalGrammarFetchStatus.loading;
    errorMessage = null;
    notifyListeners();

    try {
      final loaded = await _repository.getPersonalGrammarLessons();

      if (!_isCurrent(revision, userId)) return;

      _lessons = loaded;
      status = PersonalGrammarFetchStatus.loaded;
    } catch (error) {
      if (!_isCurrent(revision, userId)) return;

      errorMessage = error is AppException
          ? error.message
          : 'Không thể tải bài ngữ pháp cá nhân.';

      status = PersonalGrammarFetchStatus.error;
    }

    if (_isCurrent(revision, userId)) {
      notifyListeners();
    }
  }

  Future<GrammarLesson> saveLesson({
    String? lessonId,
    required String lessonTitle,
    required String category,
    required String contentMarkdown,
  }) async {
    final revision = _scopeRevision;
    final userId = _requireUser();

    isSaving = true;
    errorMessage = null;
    notifyListeners();

    try {
      final saved = lessonId == null
          ? await _repository.createPersonalGrammarLesson(
              lessonTitle: lessonTitle,
              category: category,
              contentMarkdown: contentMarkdown,
            )
          : await _repository.updatePersonalGrammarLesson(
              lessonId: lessonId,
              lessonTitle: lessonTitle,
              category: category,
              contentMarkdown: contentMarkdown,
            );

      _ensureCurrent(revision, userId);

      final updated = List<GrammarLesson>.of(_lessons);

      final index = updated.indexWhere((item) => item.id == saved.id);

      if (index >= 0) {
        updated[index] = saved;
      } else {
        updated.insert(0, saved);
      }

      _lessons = List.unmodifiable(updated);
      status = PersonalGrammarFetchStatus.loaded;

      return saved;
    } catch (error) {
      if (_isCurrent(revision, userId)) {
        errorMessage = error is AppException
            ? error.message
            : 'Không thể lưu bài ngữ pháp.';
      }

      rethrow;
    } finally {
      if (_isCurrent(revision, userId)) {
        isSaving = false;
        notifyListeners();
      }
    }
  }

  Future<void> deleteLesson(String lessonId) async {
    final revision = _scopeRevision;
    final userId = _requireUser();

    deletingId = lessonId;
    errorMessage = null;
    notifyListeners();

    try {
      await _repository.deletePersonalGrammarLesson(lessonId);

      _ensureCurrent(revision, userId);

      _lessons = List.unmodifiable(
        _lessons.where((lesson) => lesson.id != lessonId),
      );

      status = PersonalGrammarFetchStatus.loaded;
    } catch (error) {
      if (_isCurrent(revision, userId)) {
        errorMessage = error is AppException
            ? error.message
            : 'Không thể xóa bài ngữ pháp.';
      }

      rethrow;
    } finally {
      if (_isCurrent(revision, userId)) {
        deletingId = null;
        notifyListeners();
      }
    }
  }

  void resetForUserScopeChange() {
    _scopeRevision++;

    status = PersonalGrammarFetchStatus.idle;
    _lessons = const [];

    errorMessage = null;
    isSaving = false;
    deletingId = null;

    notifyListeners();
  }

  String _requireUser() {
    final userId = _currentUserId()?.trim();

    if (userId == null || userId.isEmpty) {
      throw const AppException.unauthorized(
        message: 'Bạn cần đăng nhập để quản lý bài ngữ pháp cá nhân.',
      );
    }

    return userId;
  }

  bool _isCurrent(int revision, String userId) =>
      revision == _scopeRevision && _currentUserId()?.trim() == userId;

  void _ensureCurrent(int revision, String userId) {
    if (!_isCurrent(revision, userId)) {
      throw const AppException.cancelled(
        message: 'Thao tác đã bị hủy do tài khoản thay đổi.',
      );
    }
  }
}
