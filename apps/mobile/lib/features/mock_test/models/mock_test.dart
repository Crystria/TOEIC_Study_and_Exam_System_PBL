class MockTest {
  const MockTest({
    required this.testId,
    required this.title,
    required this.durationSeconds,
    required this.createdAt,
    required this.totalQuestions,
  });

  static const int fullTestQuestionCount = 200;

  final String testId;
  final String title;
  final int durationSeconds;
  final DateTime createdAt;
  final int totalQuestions;

  /// Một đề chỉ được xem là Full Test khi có đủ 200 câu.
  bool get supportsFullTest => totalQuestions == fullTestQuestionCount;

  /// Đề đã public nhưng chưa đủ 200 câu.
  bool get isPartOnly => !supportsFullTest;

  String get durationLabel {
    final minutes = durationSeconds ~/ 60;

    if (minutes % 60 == 0) {
      return '${minutes ~/ 60} giờ';
    }

    if (minutes > 60) {
      return '${minutes ~/ 60} giờ ${minutes % 60} phút';
    }

    return '$minutes phút';
  }
}
