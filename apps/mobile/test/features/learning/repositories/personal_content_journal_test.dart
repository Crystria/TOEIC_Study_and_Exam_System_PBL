import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:toeic_mobile/features/learning/repositories/personal_content_journal.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  test(
    'reuses the same key and payload after an ambiguous create failure',
    () async {
      final journal = PersonalContentJournal();
      final payload = <String, dynamic>{'topicName': 'Business vocabulary'};

      final first = await journal.getOrCreate(
        userId: 'user-a',
        operation: 'topic',
        payload: payload,
      );
      final retry = await journal.getOrCreate(
        userId: 'user-a',
        operation: 'topic',
        payload: payload,
      );

      expect(retry.key, first.key);
      expect(retry.payload, payload);
      final pending = await journal.readPending('user-a');
      expect(pending['topic']?.key, first.key);
      await expectLater(
        journal.getOrCreate(
          userId: 'user-a',
          operation: 'topic',
          payload: <String, dynamic>{'topicName': 'Different topic'},
        ),
        throwsStateError,
      );
    },
  );

  test(
    'acknowledges only the matching key before accepting a new intent',
    () async {
      final journal = PersonalContentJournal();
      final first = await journal.getOrCreate(
        userId: 'user-a',
        operation: 'word',
        payload: <String, dynamic>{'word': 'allocate'},
      );

      await expectLater(
        journal.acknowledge(
          userId: 'user-a',
          operation: 'word',
          key: 'wrong-key',
        ),
        throwsStateError,
      );

      await journal.acknowledge(
        userId: 'user-a',
        operation: 'word',
        key: first.key,
      );
      final next = await journal.getOrCreate(
        userId: 'user-a',
        operation: 'word',
        payload: <String, dynamic>{'word': 'allocate'},
      );

      expect(next.key, isNot(first.key));
    },
  );

  test('isolates pending private content by account', () async {
    final journal = PersonalContentJournal();
    final userA = await journal.getOrCreate(
      userId: 'user-a',
      operation: 'topic',
      payload: <String, dynamic>{'topicName': 'A private list'},
    );
    final userB = await journal.getOrCreate(
      userId: 'user-b',
      operation: 'topic',
      payload: <String, dynamic>{'topicName': 'B private list'},
    );

    expect(userB.key, isNot(userA.key));
    expect(
      (await journal.getOrCreate(
        userId: 'user-a',
        operation: 'topic',
        payload: <String, dynamic>{'topicName': 'A private list'},
      )).key,
      userA.key,
    );
  });

  test(
    'serializes concurrent identical creates to one idempotency key',
    () async {
      final journal = PersonalContentJournal();
      final results = await Future.wait([
        journal.getOrCreate(
          userId: 'user-a',
          operation: 'topic',
          payload: <String, dynamic>{'topicName': 'Same'},
        ),
        journal.getOrCreate(
          userId: 'user-a',
          operation: 'topic',
          payload: <String, dynamic>{'topicName': 'Same'},
        ),
      ]);

      expect(results[0].key, results[1].key);
    },
  );
}
