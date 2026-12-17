import 'package:flutter/foundation.dart';

import '../../../core/errors/app_exception.dart';
import '../models/personal_vocabulary_models.dart';
import '../repositories/personal_vocabulary_repository.dart';

enum PersonalVocabularyStatus { idle, loading, loaded, error }

class PersonalVocabularyProvider extends ChangeNotifier {
  PersonalVocabularyProvider({
    required PersonalVocabularyRepository repository,
    required String? Function() currentUserId,
  }) : _repository = repository,
       _currentUserId = currentUserId;

  final PersonalVocabularyRepository _repository;
  final String? Function() _currentUserId;
  int _scopeRevision = 0;

  PersonalVocabularyStatus topicStatus = PersonalVocabularyStatus.idle;
  PersonalVocabularyStatus wordStatus = PersonalVocabularyStatus.idle;
  List<PersonalVocabularyTopic> _topics = const [];
  List<PersonalVocabularyWord> _words = const [];
  String? _activeTopicId;
  String? errorMessage;
  bool isSaving = false;
  String? deletingId;

  List<PersonalVocabularyTopic> get topics => List.unmodifiable(_topics);
  List<PersonalVocabularyWord> get words => List.unmodifiable(_words);
  PersonalVocabularyTopic? get activeTopic {
    for (final item in _topics) {
      if (item.id == _activeTopicId) return item;
    }
    return null;
  }

  Future<void> loadTopics({String? keyword, bool forceRefresh = false}) async {
    if (topicStatus == PersonalVocabularyStatus.loading) return;
    if (topicStatus == PersonalVocabularyStatus.loaded &&
        !forceRefresh &&
        (keyword == null || keyword.isEmpty))
      return;
    final scope = _capture();
    topicStatus = PersonalVocabularyStatus.loading;
    errorMessage = null;
    notifyListeners();
    try {
      final loaded = await _repository.listTopics(keyword: keyword);
      _ensure(scope);
      _topics = List.unmodifiable(loaded);
      topicStatus = PersonalVocabularyStatus.loaded;
    } catch (error) {
      if (!_isCurrent(scope)) return;
      errorMessage = _message(error, 'Không thể tải từ vựng cá nhân.');
      topicStatus = PersonalVocabularyStatus.error;
    }
    if (_isCurrent(scope)) notifyListeners();
  }

  Future<void> loadWords({
    required String topicId,
    String? keyword,
    bool forceRefresh = false,
  }) async {
    if (wordStatus == PersonalVocabularyStatus.loading) return;
    final scope = _capture();
    _activeTopicId = topicId;
    wordStatus = PersonalVocabularyStatus.loading;
    errorMessage = null;
    notifyListeners();
    try {
      final loaded = await _repository.listWords(
        topicId: topicId,
        keyword: keyword,
      );
      _ensure(scope);
      _words = List.unmodifiable(loaded);
      wordStatus = PersonalVocabularyStatus.loaded;
    } catch (error) {
      if (!_isCurrent(scope)) return;
      errorMessage = _message(error, 'Không thể tải danh sách từ.');
      wordStatus = PersonalVocabularyStatus.error;
    }
    if (_isCurrent(scope)) notifyListeners();
  }

  Future<PersonalVocabularyTopic> saveTopic({
    String? topicId,
    required String topicName,
  }) async {
    final scope = _capture();
    isSaving = true;
    errorMessage = null;
    notifyListeners();
    try {
      final saved = topicId == null
          ? await _repository.createTopic(topicName)
          : await _repository.updateTopic(
              topicId: topicId,
              topicName: topicName,
            );
      _ensure(scope);
      final next = List<PersonalVocabularyTopic>.of(_topics);
      final index = next.indexWhere((item) => item.id == saved.id);
      if (index >= 0) {
        next[index] = saved;
      } else {
        next.insert(0, saved);
      }
      _topics = List.unmodifiable(next);
      topicStatus = PersonalVocabularyStatus.loaded;
      return saved;
    } catch (error) {
      if (_isCurrent(scope))
        errorMessage = _message(error, 'Không thể lưu chủ đề.');
      rethrow;
    } finally {
      if (_isCurrent(scope)) {
        isSaving = false;
        notifyListeners();
      }
    }
  }

  Future<void> deleteTopic(String topicId) async {
    final scope = _capture();
    deletingId = topicId;
    errorMessage = null;
    notifyListeners();
    try {
      await _repository.deleteTopic(topicId);
      _ensure(scope);
      _topics = List.unmodifiable(_topics.where((item) => item.id != topicId));
      if (_activeTopicId == topicId) {
        _activeTopicId = null;
        _words = const [];
      }
      topicStatus = PersonalVocabularyStatus.loaded;
    } catch (error) {
      if (_isCurrent(scope))
        errorMessage = _message(error, 'Không thể xóa chủ đề.');
      rethrow;
    } finally {
      if (_isCurrent(scope)) {
        deletingId = null;
        notifyListeners();
      }
    }
  }

  Future<PersonalVocabularyWord> saveWord({
    String? vocabularyId,
    required String topicId,
    required String word,
    required String definition,
    String? phonetic,
    String? example,
  }) async {
    final scope = _capture();
    isSaving = true;
    errorMessage = null;
    notifyListeners();
    try {
      final saved = vocabularyId == null
          ? await _repository.createWord(
              topicId: topicId,
              word: word,
              definition: definition,
              phonetic: phonetic,
              example: example,
            )
          : await _repository.updateWord(
              vocabularyId: vocabularyId,
              topicId: topicId,
              word: word,
              definition: definition,
              phonetic: phonetic,
              example: example,
            );
      _ensure(scope);
      final next = List<PersonalVocabularyWord>.of(_words);
      final index = next.indexWhere((item) => item.id == saved.id);
      if (index >= 0) {
        next[index] = saved;
      } else {
        next.insert(0, saved);
      }
      _words = List.unmodifiable(next);
      _updateTopicCount(topicId, next.length);
      wordStatus = PersonalVocabularyStatus.loaded;
      return saved;
    } catch (error) {
      if (_isCurrent(scope))
        errorMessage = _message(error, 'Không thể lưu từ vựng.');
      rethrow;
    } finally {
      if (_isCurrent(scope)) {
        isSaving = false;
        notifyListeners();
      }
    }
  }

  Future<void> deleteWord(String vocabularyId) async {
    final scope = _capture();
    deletingId = vocabularyId;
    errorMessage = null;
    notifyListeners();
    try {
      await _repository.deleteWord(vocabularyId);
      _ensure(scope);
      _words = List.unmodifiable(
        _words.where((item) => item.id != vocabularyId),
      );
      if (_activeTopicId != null)
        _updateTopicCount(_activeTopicId!, _words.length);
      wordStatus = PersonalVocabularyStatus.loaded;
    } catch (error) {
      if (_isCurrent(scope))
        errorMessage = _message(error, 'Không thể xóa từ vựng.');
      rethrow;
    } finally {
      if (_isCurrent(scope)) {
        deletingId = null;
        notifyListeners();
      }
    }
  }

  void _updateTopicCount(String topicId, int count) {
    _topics = List.unmodifiable(
      _topics.map(
        (topic) => topic.id == topicId
            ? PersonalVocabularyTopic(
                id: topic.id,
                name: topic.name,
                vocabularyCount: count,
                createdAt: topic.createdAt,
                updatedAt: topic.updatedAt,
              )
            : topic,
      ),
    );
  }

  void resetForUserScopeChange() {
    _scopeRevision++;
    topicStatus = PersonalVocabularyStatus.idle;
    wordStatus = PersonalVocabularyStatus.idle;
    _topics = const [];
    _words = const [];
    _activeTopicId = null;
    errorMessage = null;
    isSaving = false;
    deletingId = null;
    _repository.resetForUserScopeChange();
    notifyListeners();
  }

  _PersonalVocabularyScope _capture() {
    final user = _currentUserId()?.trim();
    if (user == null || user.isEmpty)
      throw const AppException.unauthorized(
        message: 'Bạn cần đăng nhập để sử dụng từ vựng cá nhân.',
      );
    return _PersonalVocabularyScope(user, _scopeRevision);
  }

  bool _isCurrent(_PersonalVocabularyScope scope) =>
      scope.revision == _scopeRevision &&
      _currentUserId()?.trim() == scope.userId;
  void _ensure(_PersonalVocabularyScope scope) {
    if (!_isCurrent(scope))
      throw const AppException.cancelled(
        message: 'Thao tác đã bị hủy do tài khoản thay đổi.',
      );
  }

  String _message(Object error, String fallback) => error is AppException
      ? error.message
      : error is StateError
      ? error.message
      : fallback;
}

class _PersonalVocabularyScope {
  const _PersonalVocabularyScope(this.userId, this.revision);
  final String userId;
  final int revision;
}
