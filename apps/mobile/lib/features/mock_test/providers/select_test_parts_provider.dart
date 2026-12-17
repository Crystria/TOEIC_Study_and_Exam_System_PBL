// ignore_for_file: prefer_initializing_formals
import 'package:flutter/foundation.dart';

import '../../../core/errors/app_exception.dart';

import '../models/mock_test.dart';
import '../models/test_attempt.dart';
import '../models/test_part.dart';
import '../repositories/mock_test_attempt_repository.dart';
import '../repositories/mock_test_repository.dart';

enum SelectPartsStatus { idle, loading, loaded, starting, error }

class SelectTestPartsProvider extends ChangeNotifier {
  SelectTestPartsProvider({
    required MockTestRepository testRepository,
    required MockTestAttemptRepository attemptRepository,
  }) : _testRepository = testRepository,
       _attemptRepository = attemptRepository;

  final MockTestRepository _testRepository;
  final MockTestAttemptRepository _attemptRepository;

  static const int fullDurationSeconds = 7200;
  static const int minPartDurationSeconds = 300;
  static const int maxPartDurationSeconds = 10800;
  static const int defaultPartDurationSeconds = 1800;

  static const Map<int, String> durationLabels = {
    300: '5 phút',
    900: '15 phút',
    1800: '30 phút',
    3600: '1 giờ',
    5400: '1 giờ 30 phút',
    7200: '2 giờ',
    10800: '3 giờ',
  };

  SelectPartsStatus status = SelectPartsStatus.idle;
  TestAttemptMode _mode = TestAttemptMode.full;
  MockTest? test;
  List<TestPart> parts = const [];
  final Set<int> _selectedParts = {};
  int selectedDurationSeconds = defaultPartDurationSeconds;
  String? errorMessage;
  String? createdAttemptId;
  int _requestId = 0;

  TestAttemptMode get mode => _mode;
  Set<int> get selectedParts => Set<int>.unmodifiable(_selectedParts);
  List<TestPart> get availableParts =>
      parts.where((part) => part.available).toList(growable: false);

  /// Chỉ cho phép Full Test khi đủ 200 câu và cả 7 Part đều khả dụng.
  bool get supportsFullMode {
    final currentTest = test;
    if (currentTest == null ||
        !currentTest.supportsFullTest ||
        parts.length != 7) {
      return false;
    }
    final total = parts.fold<int>(0, (sum, part) => sum + part.totalQuestions);
    return total == 200 && parts.every((part) => part.available);
  }

  int get totalQuestions => parts
      .where((part) => _selectedParts.contains(part.part) && part.available)
      .fold(0, (total, part) => total + part.totalQuestions);
  bool get allSelected =>
      availableParts.isNotEmpty &&
      availableParts.every((part) => _selectedParts.contains(part.part));
  bool get canStart =>
      status == SelectPartsStatus.loaded &&
      (_mode == TestAttemptMode.full
          ? supportsFullMode
          : _selectedParts.isNotEmpty &&
                availableParts.isNotEmpty &&
                selectedDurationSeconds >= minPartDurationSeconds &&
                selectedDurationSeconds <= maxPartDurationSeconds);

  Future<void> loadStructure(
    String testId, {
    TestAttemptMode initialMode = TestAttemptMode.full,
  }) async {
    final requestId = ++_requestId;
    status = SelectPartsStatus.loading;
    errorMessage = null;
    test = null;
    parts = const [];
    _selectedParts.clear();
    _mode = initialMode;
    selectedDurationSeconds = defaultPartDurationSeconds;
    createdAttemptId = null;
    notifyListeners();

    try {
      final results = await Future.wait<Object>([
        _testRepository.getTest(testId),
        _testRepository.getTestParts(testId),
      ]);
      if (requestId != _requestId) return;
      test = results[0] as MockTest;
      parts = results[1] as List<TestPart>;
      // Nếu đề không đủ điều kiện Full Test,
      // tự động chuyển sang chế độ luyện theo Part.
      if (_mode == TestAttemptMode.full && !supportsFullMode) {
        _mode = TestAttemptMode.part;
      }
      status = SelectPartsStatus.loaded;
    } catch (error) {
      if (requestId != _requestId) return;
      errorMessage = error is AppException
          ? error.message
          : 'Không thể tải cấu trúc đề thi. Vui lòng thử lại.';
      status = SelectPartsStatus.error;
    }
    if (requestId == _requestId) notifyListeners();
  }

  void resetForUserScopeChange() {
    _requestId++;
    status = SelectPartsStatus.idle;
    _mode = TestAttemptMode.full;
    test = null;
    parts = const [];
    _selectedParts.clear();
    selectedDurationSeconds = defaultPartDurationSeconds;
    errorMessage = null;
    createdAttemptId = null;
    notifyListeners();
  }

  void setMode(TestAttemptMode value) {
    if (status != SelectPartsStatus.loaded) return;
    // Không cho chuyển sang FULL nếu đề không đủ điều kiện.
    if (value == TestAttemptMode.full && !supportsFullMode) {
      _mode = TestAttemptMode.part;
      errorMessage = 'Đề thi chưa đủ 200 câu. Vui lòng luyện theo Part.';
      notifyListeners();
      return;
    }

    if (_mode == value) return;
    _mode = value;
    errorMessage = null;
    notifyListeners();
  }

  void togglePart(int partNumber) {
    TestPart? part;
    for (final item in parts) {
      if (item.part == partNumber) {
        part = item;
        break;
      }
    }
    if (part == null || !part.available || status != SelectPartsStatus.loaded) {
      return;
    }
    if (_selectedParts.contains(partNumber)) {
      _selectedParts.remove(partNumber);
    } else {
      _selectedParts.add(partNumber);
    }
    errorMessage = null;
    notifyListeners();
  }

  void toggleAllParts() {
    if (status != SelectPartsStatus.loaded) return;
    if (allSelected) {
      _selectedParts.clear();
    } else {
      _selectedParts
        ..clear()
        ..addAll(availableParts.map((part) => part.part));
    }
    errorMessage = null;
    notifyListeners();
  }

  void selectDuration(int seconds) {
    if (status != SelectPartsStatus.loaded ||
        !durationLabels.containsKey(seconds)) {
      return;
    }
    selectedDurationSeconds = seconds;
    errorMessage = null;
    notifyListeners();
  }

  Future<TestAttempt?> startAttempt(String testId) async {
    if (!canStart) {
      if (_mode == TestAttemptMode.full && !supportsFullMode) {
        errorMessage =
            'Đề thi chưa đủ 200 câu để thi đầy đủ. '
            'Vui lòng chọn luyện theo Part.';
      } else if (_mode == TestAttemptMode.part && _selectedParts.isEmpty) {
        errorMessage = 'Vui lòng chọn ít nhất một Part.';
      } else {
        errorMessage = 'Thông tin lựa chọn chưa hợp lệ.';
      }

      notifyListeners();
      return null;
    }

    final requestId = _requestId;
    status = SelectPartsStatus.starting;
    errorMessage = null;
    notifyListeners();

    try {
      final attempt = _mode == TestAttemptMode.full
          ? await _attemptRepository.startFullAttempt(testId)
          : await _attemptRepository.startPartAttempt(
              testId: testId,
              parts: _selectedParts.toList()..sort(),
              durationSeconds: selectedDurationSeconds,
            );
      if (requestId != _requestId) return null;
      createdAttemptId = attempt.attemptId;
      status = SelectPartsStatus.loaded;
      notifyListeners();
      return attempt;
    } catch (error) {
      if (requestId != _requestId) return null;
      errorMessage = error is AppException
          ? error.message
          : 'Không thể tạo phiên thi. Vui lòng thử lại.';
      status = SelectPartsStatus.loaded;
      notifyListeners();
      return null;
    }
  }

  @override
  void dispose() {
    // Invalidate asynchronous work before ChangeNotifier releases its listeners.
    _requestId++;
    super.dispose();
  }
}
