import 'package:flutter_test/flutter_test.dart';

import 'package:toeic_mobile/features/mock_test/models/mock_test.dart';
import 'package:toeic_mobile/features/mock_test/models/test_part.dart';
import 'package:toeic_mobile/features/mock_test/models/test_attempt.dart';
import 'package:toeic_mobile/features/mock_test/providers/mock_test_select_provider.dart';
import 'package:toeic_mobile/features/mock_test/providers/select_test_parts_provider.dart';
import 'package:toeic_mobile/features/mock_test/repositories/mock_test_repository.dart';
import 'package:toeic_mobile/features/mock_test/repositories/mock_test_attempt_repository.dart';

void main() {
  late _FakeMockTestRepository repository;

  final fullTest = _createTest(id: 'full-test', questions: 200);

  final partOnlyTest = _createTest(id: 'part-test', questions: 6);

  setUp(() {
    repository = _FakeMockTestRepository(
      tests: [fullTest, partOnlyTest],
      parts: _partOnlyStructure(),
    );
  });

  test('Full Test classification requires exactly 200 questions', () {
    expect(fullTest.supportsFullTest, isTrue);
    expect(fullTest.isPartOnly, isFalse);

    expect(partOnlyTest.supportsFullTest, isFalse);
    expect(partOnlyTest.isPartOnly, isTrue);
  });

  test('All filter displays both Full and Part-only tests', () async {
    final provider = MockTestSelectProvider(repository: repository);

    addTearDown(provider.dispose);

    await provider.loadTests();

    expect(provider.visibleTests, hasLength(2));
  });

  test('Full Test filter excludes Part-only tests', () async {
    final provider = MockTestSelectProvider(repository: repository);

    addTearDown(provider.dispose);

    await provider.loadTests();

    provider.changeFilter(TestFilter.fullTest);

    expect(provider.visibleTests, hasLength(1));
    expect(provider.visibleTests.first.testId, 'full-test');
  });

  test('Part filter includes both Full and Part-only tests', () async {
    final provider = MockTestSelectProvider(repository: repository);

    addTearDown(provider.dispose);

    await provider.loadTests();

    provider.changeFilter(TestFilter.byPart);

    expect(provider.visibleTests, hasLength(2));
    expect(
      provider.visibleTests.map((test) => test.testId),
      containsAll(['full-test', 'part-test']),
    );
  });

  test('Part-only test automatically switches from FULL to PART', () async {
    final provider = SelectTestPartsProvider(
      testRepository: repository,
      attemptRepository: _UnusedAttemptRepository(),
    );

    addTearDown(provider.dispose);

    await provider.loadStructure(
      'part-test',
      initialMode: TestAttemptMode.full,
    );

    expect(provider.mode, TestAttemptMode.part);
    expect(provider.supportsFullMode, isFalse);
    expect(provider.canStart, isFalse);

    provider.togglePart(1);

    expect(provider.selectedParts, contains(1));
    expect(provider.canStart, isTrue);
  });

  test('Part-only test cannot switch back to FULL', () async {
    final provider = SelectTestPartsProvider(
      testRepository: repository,
      attemptRepository: _UnusedAttemptRepository(),
    );

    addTearDown(provider.dispose);

    await provider.loadStructure(
      'part-test',
      initialMode: TestAttemptMode.full,
    );

    provider.setMode(TestAttemptMode.full);

    expect(provider.mode, TestAttemptMode.part);
    expect(provider.supportsFullMode, isFalse);
  });
}

MockTest _createTest({required String id, required int questions}) {
  return MockTest(
    testId: id,
    title: 'ETS Test',
    durationSeconds: 7200,
    createdAt: DateTime.utc(2026, 12, 1),
    totalQuestions: questions,
  );
}

List<TestPart> _partOnlyStructure() {
  const counts = [6, 0, 0, 0, 0, 0, 0];

  return List.generate(
    7,
    (index) => TestPart(
      part: index + 1,
      title: 'Part ${index + 1}',
      totalQuestions: counts[index],
      groupCount: 0,
      available: index == 0,
    ),
  );
}

class _FakeMockTestRepository implements MockTestRepository {
  _FakeMockTestRepository({required this.tests, required this.parts});

  final List<MockTest> tests;
  final List<TestPart> parts;

  @override
  Future<List<MockTest>> getTests() async => tests;

  @override
  Future<MockTest> getTest(String testId) async {
    return tests.firstWhere((test) => test.testId == testId);
  }

  @override
  Future<List<TestPart>> getTestParts(String testId) async {
    return parts;
  }

  @override
  void resetForUserScopeChange() {}
}

class _UnusedAttemptRepository implements MockTestAttemptRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
