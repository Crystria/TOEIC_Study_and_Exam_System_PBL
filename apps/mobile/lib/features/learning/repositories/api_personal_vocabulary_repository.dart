import '../../../core/errors/app_exception.dart';
import '../models/personal_vocabulary_dtos.dart';
import '../models/personal_vocabulary_models.dart';
import '../requests/personal_vocabulary_requests.dart';
import '../services/personal_vocabulary_api_service.dart';
import 'personal_content_journal.dart';
import 'personal_vocabulary_repository.dart';

class ApiPersonalVocabularyRepository implements PersonalVocabularyRepository {
  ApiPersonalVocabularyRepository({
    required PersonalVocabularyApiService service,
    required String? Function() currentUserId,
    PersonalContentJournal? journal,
  }) : _service = service,
       _currentUserId = currentUserId,
       _journal = journal ?? PersonalContentJournal();

  final PersonalVocabularyApiService _service;
  final String? Function() _currentUserId;
  final PersonalContentJournal _journal;
  int _scopeRevision = 0;
  static const _pageSize = 50;

  @override
  void resetForUserScopeChange() => _scopeRevision++;

  _PersonalScope _capture() {
    final userId = _currentUserId()?.trim();
    if (userId == null || userId.isEmpty) {
      throw const AppException.unauthorized(
        message: 'Bạn cần đăng nhập để quản lý từ vựng cá nhân.',
      );
    }
    return _PersonalScope(userId, _scopeRevision);
  }

  void _ensure(_PersonalScope scope) {
    if (scope.revision != _scopeRevision ||
        _currentUserId()?.trim() != scope.userId) {
      throw const AppException.cancelled(
        message: 'Thao tác từ vựng cá nhân bị hủy do tài khoản thay đổi.',
      );
    }
  }

  Future<void> _recoverPendingCreates(_PersonalScope scope) async {
    final pending = await _journal.readPending(scope.userId);
    _ensure(scope);

    final topicIntent = pending['topic'];
    if (topicIntent != null) {
      final name = _journalString(topicIntent.payload, 'topicName');
      final request = CreatePersonalVocabularyTopicRequestDto(topicName: name);
      final dto = await _service.createTopic(
        request: request,
        idempotencyKey: topicIntent.key,
      );
      _ensure(scope);
      if (dto.topicName != request.topicName.trim()) {
        throw const FormatException(
          'Recovered personal topic does not match its pending request.',
        );
      }
      await _journal.acknowledge(
        userId: scope.userId,
        operation: 'topic',
        key: topicIntent.key,
      );
      _ensure(scope);
    }

    final wordIntent = pending['word'];
    if (wordIntent != null) {
      final request = CreatePersonalVocabularyWordRequestDto(
        topicId: _journalString(wordIntent.payload, 'topicId'),
        word: _journalString(wordIntent.payload, 'word'),
        definition: _journalString(wordIntent.payload, 'definition'),
        phonetic: _journalOptionalString(wordIntent.payload, 'phonetic'),
        example: _journalOptionalString(wordIntent.payload, 'example'),
      );
      final dto = await _service.createWord(
        request: request,
        idempotencyKey: wordIntent.key,
      );
      _ensure(scope);
      if (dto.topicId != request.topicId ||
          dto.word != request.word.trim() ||
          dto.definition != request.definition.trim()) {
        throw const FormatException(
          'Recovered personal vocabulary does not match its pending request.',
        );
      }
      await _journal.acknowledge(
        userId: scope.userId,
        operation: 'word',
        key: wordIntent.key,
      );
      _ensure(scope);
    }
  }

  Future<List<T>> _pages<T>(
    _PersonalScope scope,
    Future<PersonalVocabularyPageDto<T>> Function(int page) load,
  ) async {
    final result = <T>[];
    var page = 1;
    var totalPages = 1;
    while (page <= totalPages) {
      _ensure(scope);
      final response = await load(page);
      _ensure(scope);
      if (response.page != page ||
          (page > 1 && response.totalPages != totalPages)) {
        throw const FormatException(
          'Personal vocabulary pagination changed unexpectedly.',
        );
      }
      result.addAll(response.items);
      totalPages = response.totalPages;
      if (page++ > 500)
        throw const FormatException(
          'Personal vocabulary pagination limit exceeded.',
        );
    }
    return List.unmodifiable(result);
  }

  @override
  Future<List<PersonalVocabularyTopic>> listTopics({String? keyword}) async {
    final scope = _capture();
    await _recoverPendingCreates(scope);
    _ensure(scope);
    final rows = await _pages(
      scope,
      (page) => _service.listTopics(
        query: PersonalVocabularyQueryDto(
          page: page,
          size: _pageSize,
          keyword: keyword,
        ),
      ),
    );
    _ensure(scope);
    return List.unmodifiable(rows.map((dto) => dto.toModel()));
  }

  @override
  Future<PersonalVocabularyTopic> getTopic(String topicId) async {
    final scope = _capture();
    final dto = await _service.getTopic(topicId);
    _ensure(scope);
    if (dto.topicId != topicId)
      throw const FormatException('Personal topic ID mismatch.');
    return dto.toModel();
  }

  @override
  Future<PersonalVocabularyTopic> createTopic(String topicName) async {
    final scope = _capture();
    final request = CreatePersonalVocabularyTopicRequestDto(
      topicName: topicName,
    );
    final pending = await _journal.getOrCreate(
      userId: scope.userId,
      operation: 'topic',
      payload: request.toJson(),
    );
    _ensure(scope);
    final dto = await _service.createTopic(
      request: request,
      idempotencyKey: pending.key,
    );
    _ensure(scope);
    if (dto.topicName != request.topicName.trim()) {
      throw const FormatException(
        'Created personal topic does not match its request.',
      );
    }
    await _journal.acknowledge(
      userId: scope.userId,
      operation: 'topic',
      key: pending.key,
    );
    _ensure(scope);
    return dto.toModel();
  }

  @override
  Future<PersonalVocabularyTopic> updateTopic({
    required String topicId,
    required String topicName,
  }) async {
    final scope = _capture();
    final dto = await _service.updateTopic(
      topicId: topicId,
      request: UpdatePersonalVocabularyTopicRequestDto(topicName: topicName),
    );
    _ensure(scope);
    return dto.toModel();
  }

  @override
  Future<void> deleteTopic(String topicId) async {
    final scope = _capture();
    await _service.deleteTopic(topicId);
    _ensure(scope);
  }

  @override
  Future<List<PersonalVocabularyWord>> listWords({
    required String topicId,
    String? keyword,
  }) async {
    final scope = _capture();
    await _recoverPendingCreates(scope);
    _ensure(scope);
    final rows = await _pages(
      scope,
      (page) => _service.listWords(
        query: PersonalVocabularyQueryDto(
          page: page,
          size: _pageSize,
          keyword: keyword,
          topicId: topicId,
        ),
      ),
    );
    _ensure(scope);
    if (rows.any((row) => row.topicId != topicId))
      throw const FormatException(
        'Personal vocabulary list contains a foreign topic.',
      );
    return List.unmodifiable(rows.map((dto) => dto.toModel()));
  }

  @override
  Future<PersonalVocabularyWord> getWord(String vocabularyId) async {
    final scope = _capture();
    final dto = await _service.getWord(vocabularyId);
    _ensure(scope);
    if (dto.vocabularyId != vocabularyId)
      throw const FormatException('Personal vocabulary ID mismatch.');
    return dto.toModel();
  }

  @override
  Future<PersonalVocabularyWord> createWord({
    required String topicId,
    required String word,
    required String definition,
    String? phonetic,
    String? example,
  }) async {
    final scope = _capture();
    final request = CreatePersonalVocabularyWordRequestDto(
      topicId: topicId,
      word: word,
      definition: definition,
      phonetic: phonetic,
      example: example,
    );
    final pending = await _journal.getOrCreate(
      userId: scope.userId,
      operation: 'word',
      payload: request.toJson(),
    );
    _ensure(scope);
    final dto = await _service.createWord(
      request: request,
      idempotencyKey: pending.key,
    );
    _ensure(scope);
    if (dto.topicId != topicId ||
        dto.word != request.word.trim() ||
        dto.definition != request.definition.trim()) {
      throw const FormatException(
        'Created personal vocabulary does not match its request.',
      );
    }
    await _journal.acknowledge(
      userId: scope.userId,
      operation: 'word',
      key: pending.key,
    );
    _ensure(scope);
    return dto.toModel();
  }

  @override
  Future<PersonalVocabularyWord> updateWord({
    required String vocabularyId,
    String? topicId,
    String? word,
    String? definition,
    String? phonetic,
    String? example,
  }) async {
    final scope = _capture();
    final request = UpdatePersonalVocabularyWordRequestDto(
      topicId: topicId,
      word: word,
      definition: definition,
      phonetic: phonetic,
      example: example,
      includePhonetic: true,
      includeExample: true,
    );
    final dto = await _service.updateWord(
      vocabularyId: vocabularyId,
      request: request,
    );
    _ensure(scope);
    if (topicId != null && dto.topicId != topicId) {
      throw const FormatException(
        'Updated personal vocabulary belongs to a different topic.',
      );
    }
    return dto.toModel();
  }

  @override
  Future<void> deleteWord(String vocabularyId) async {
    final scope = _capture();
    await _service.deleteWord(vocabularyId);
    _ensure(scope);
  }
}

class _PersonalScope {
  const _PersonalScope(this.userId, this.revision);
  final String userId;
  final int revision;
}

String _journalString(Map<String, dynamic> payload, String field) {
  final value = payload[field];
  if (value is! String || value.trim().isEmpty) {
    throw FormatException('Pending personal content field $field is invalid.');
  }
  return value;
}

String? _journalOptionalString(Map<String, dynamic> payload, String field) {
  final value = payload[field];
  if (value == null) return null;
  if (value is! String)
    throw FormatException('Pending personal content field $field is invalid.');
  return value;
}
