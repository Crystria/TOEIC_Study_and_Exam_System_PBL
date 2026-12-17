import '../../../core/errors/app_exception.dart';
import '../data_sources/flashcard_session_data_source.dart';
import '../models/flashcard_session_dtos.dart';
import '../requests/flashcard_session_requests.dart';
import 'flashcard_session_journal.dart';
import 'flashcard_session_repository.dart';

class ApiFlashcardSessionRepository implements FlashcardSessionRepository {
  ApiFlashcardSessionRepository({
    required FlashcardSessionDataSource remoteDataSource,
    required String? Function() currentUserId,
    FlashcardSessionJournal? journal,
  }) : _remote = remoteDataSource,
       _currentUserId = currentUserId,
       _journal = journal ?? FlashcardSessionJournal();

  final FlashcardSessionDataSource _remote;
  final String? Function() _currentUserId;
  final FlashcardSessionJournal _journal;
  int _scopeRevision = 0;

  @override
  bool get isAvailable => true;

  @override
  void resetForUserScopeChange() => _scopeRevision++;

  _FlashcardScope _captureScope() {
    final userId = _currentUserId()?.trim();
    if (userId == null || userId.isEmpty) {
      throw const AppException.unauthorized(
        message: 'Bạn cần đăng nhập để học bằng Flashcard.',
      );
    }
    return _FlashcardScope(userId: userId, revision: _scopeRevision);
  }

  void _ensureScope(_FlashcardScope scope) {
    if (scope.revision != _scopeRevision ||
        _currentUserId()?.trim() != scope.userId) {
      throw const AppException.cancelled(
        message: 'Flashcard Session đã bị hủy do tài khoản thay đổi.',
      );
    }
  }

  @override
  Future<FlashcardSessionDto> createSession({
    required String topicId,
    required FlashcardSessionMode mode,
    int limit = 10,
    String scope = 'SHARED',
  }) async {
    final userScope = _captureScope();
    final intent = await _journal.getOrCreatePendingCreate(
      userId: userScope.userId,
      topicId: topicId,
      mode: mode,
      limit: limit,
      scope: scope,
    );
    _ensureScope(userScope);
    return _createFromIntent(userScope, intent);
  }

  Future<FlashcardSessionDto> _createFromIntent(
    _FlashcardScope scope,
    FlashcardSessionCreateIntent intent,
  ) async {
    _ensureScope(scope);
    try {
      final session = await _remote.createSession(
        request: CreateFlashcardSessionRequestDto(
          topicId: intent.topicId,
          mode: intent.mode,
          limit: intent.limit,
          scope: intent.scope,
        ),
        idempotencyKey: intent.idempotencyKey,
      );
      _ensureScope(scope);
      if (session.topicId != intent.topicId ||
          session.mode != intent.mode ||
          session.scope != intent.scope) {
        throw const FormatException(
          'Backend returned a Flashcard Session inconsistent with its create intent.',
        );
      }
      await _journal.attachCreatedSession(
        userId: scope.userId,
        idempotencyKey: intent.idempotencyKey,
        session: session,
      );
      _ensureScope(scope);
      await _reconcileTerminal(scope, session);
      return session;
    } on AppException catch (error) {
      if (error.code == 'NO_ELIGIBLE_FLASHCARDS') {
        await _journal.clearPendingCreate(
          userId: scope.userId,
          idempotencyKey: intent.idempotencyKey,
        );
      }
      rethrow;
    }
  }

  @override
  Future<FlashcardSessionDto?> resumeActiveSession() async {
    final scope = _captureScope();
    final state = await _journal.read(scope.userId);
    _ensureScope(scope);
    final active = state.activeSession;
    if (active != null) {
      final session = await _remote.getSession(active.sessionId);
      _ensureScope(scope);
      await _reconcileTerminal(
        scope,
        session,
        pendingSubmit: state.pendingSubmit,
      );
      return session;
    }
    final pendingCreate = state.pendingCreate;
    if (pendingCreate == null) return null;
    return _createFromIntent(scope, pendingCreate);
  }

  @override
  Future<FlashcardSessionDto> getSession(String sessionId) async {
    final scope = _captureScope();
    final state = await _journal.read(scope.userId);
    _ensureScope(scope);
    if (state.activeSession?.sessionId != sessionId) {
      throw StateError(
        'Flashcard Session does not match the active account journal.',
      );
    }
    final session = await _remote.getSession(sessionId);
    _ensureScope(scope);
    await _reconcileTerminal(
      scope,
      session,
      pendingSubmit: state.pendingSubmit,
    );
    return session;
  }

  @override
  Future<void> saveReview({
    required String sessionId,
    required FlashcardSessionReviewRequestDto review,
  }) async {
    final scope = _captureScope();
    final state = await _journal.read(scope.userId);
    _ensureScope(scope);
    if (state.activeSession?.sessionId != sessionId) {
      throw StateError(
        'Flashcard review does not belong to the active session.',
      );
    }
    if (state.pendingSubmit != null) {
      throw StateError(
        'Cannot change Flashcard reviews while submit is pending.',
      );
    }
    await _remote.saveReviews(
      sessionId: sessionId,
      request: SaveFlashcardSessionReviewsRequestDto(reviews: [review]),
    );
    _ensureScope(scope);
  }

  @override
  Future<SubmitFlashcardSessionRequestDto?> getPendingSubmitRequest(
    String sessionId,
  ) async {
    final scope = _captureScope();
    final pending = await _journal.getPendingSubmit(scope.userId, sessionId);
    _ensureScope(scope);
    return pending?.request;
  }

  @override
  Future<FlashcardSessionResultDto> submitSession({
    required String sessionId,
    required List<FlashcardSessionReviewRequestDto> reviews,
    required List<FlashcardSessionAnswerRequestDto> answers,
  }) async {
    final scope = _captureScope();
    final state = await _journal.read(scope.userId);
    _ensureScope(scope);
    if (state.activeSession?.sessionId != sessionId) {
      throw StateError(
        'Flashcard submit does not belong to the active session.',
      );
    }
    final pending = await _journal.getOrCreatePendingSubmit(
      userId: scope.userId,
      sessionId: sessionId,
      reviews: reviews,
      answers: answers,
    );
    _ensureScope(scope);
    return _submitPending(scope, pending);
  }

  @override
  Future<FlashcardSessionResultDto> retryPendingSubmit({
    required String sessionId,
    required SubmitFlashcardSessionRequestDto request,
  }) async {
    final scope = _captureScope();
    await _journal.assertPendingSubmit(
      userId: scope.userId,
      sessionId: sessionId,
      request: request,
    );
    _ensureScope(scope);
    return _submitPending(
      scope,
      FlashcardPendingSubmit(sessionId: sessionId, request: request),
    );
  }

  Future<FlashcardSessionResultDto> _submitPending(
    _FlashcardScope scope,
    FlashcardPendingSubmit pending,
  ) async {
    final result = await _remote.submitSession(
      sessionId: pending.sessionId,
      request: pending.request,
    );
    _ensureScope(scope);
    if (result.sessionId != pending.sessionId ||
        result.operationId != pending.request.operationId) {
      throw const FormatException(
        'Flashcard submit response does not match the pending transaction.',
      );
    }
    await _journal.clearPendingSubmit(
      userId: scope.userId,
      operationId: pending.request.operationId,
    );
    _ensureScope(scope);
    return result;
  }

  @override
  Future<void> cancelSession(String sessionId) async {
    final scope = _captureScope();
    final state = await _journal.read(scope.userId);
    _ensureScope(scope);
    if (state.activeSession?.sessionId != sessionId) {
      throw StateError('Flashcard Session does not match active journal.');
    }
    if (state.pendingSubmit != null) {
      throw StateError(
        'Cannot cancel while submit is pending and needs recovery.',
      );
    }
    await _remote.cancelSession(sessionId);
    _ensureScope(scope);
    await _journal.clearSession(userId: scope.userId, sessionId: sessionId);
    _ensureScope(scope);
  }

  @override
  Future<void> acknowledgeCompletedSession(String sessionId) async {
    final scope = _captureScope();
    final session = await _remote.getSession(sessionId);
    _ensureScope(scope);
    if (session.status != FlashcardSessionStatus.completed ||
        session.result == null) {
      throw StateError(
        'Only a completed Flashcard Session can be acknowledged.',
      );
    }
    final pending = await _journal.getPendingSubmit(scope.userId, sessionId);
    _ensureScope(scope);
    if (pending != null &&
        pending.request.operationId != session.result!.operationId) {
      throw const FormatException(
        'Completed Flashcard Session does not match pending submit operation.',
      );
    }
    if (pending != null) {
      await _journal.clearPendingSubmit(
        userId: scope.userId,
        operationId: pending.request.operationId,
      );
      _ensureScope(scope);
    }
    await _journal.clearSession(userId: scope.userId, sessionId: sessionId);
    _ensureScope(scope);
  }

  Future<void> _reconcileTerminal(
    _FlashcardScope scope,
    FlashcardSessionDto session, {
    FlashcardPendingSubmit? pendingSubmit,
  }) async {
    if (session.status == FlashcardSessionStatus.completed) {
      final result = session.result;
      if (result == null)
        throw const FormatException(
          'Completed Flashcard Session has no result.',
        );
      if (pendingSubmit != null) {
        if (pendingSubmit.request.operationId != result.operationId) {
          throw const FormatException(
            'Flashcard completion operation ID does not match journal.',
          );
        }
        await _journal.clearPendingSubmit(
          userId: scope.userId,
          operationId: pendingSubmit.request.operationId,
        );
        _ensureScope(scope);
      }
    } else if (session.status == FlashcardSessionStatus.canceled ||
        session.status == FlashcardSessionStatus.expired) {
      if (pendingSubmit != null) {
        await _journal.clearPendingSubmit(
          userId: scope.userId,
          operationId: pendingSubmit.request.operationId,
        );
        _ensureScope(scope);
      }
      await _journal.clearSession(
        userId: scope.userId,
        sessionId: session.sessionId,
      );
      _ensureScope(scope);
    }
  }
}

class _FlashcardScope {
  const _FlashcardScope({required this.userId, required this.revision});
  final String userId;
  final int revision;
}
