import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/learning/models/personal_vocabulary_models.dart';
import 'package:toeic_mobile/features/learning/providers/personal_vocabulary_provider.dart';
import 'package:toeic_mobile/features/learning/repositories/personal_vocabulary_repository.dart';

void main() {
  test('loads personal topics and clears in-memory data on account switch', () async {
    var userId = 'user-a';
    final repository = _FakePersonalVocabularyRepository(currentUserId: () => userId);
    final provider = PersonalVocabularyProvider(
      repository: repository,
      currentUserId: () => userId,
    );
    addTearDown(provider.dispose);

    await provider.loadTopics();
    expect(provider.topics.map((item) => item.id), ['topic-a']);

    userId = 'user-b';
    provider.resetForUserScopeChange();
    expect(provider.topics, isEmpty);
    expect(provider.words, isEmpty);
    expect(repository.resetCount, 1);

    await provider.loadTopics();
    expect(provider.topics, isEmpty);
  });

  test('creates, updates and deletes personal topics and words', () async {
    final repository = _FakePersonalVocabularyRepository(currentUserId: () => 'user-a');
    final provider = PersonalVocabularyProvider(
      repository: repository,
      currentUserId: () => 'user-a',
    );
    addTearDown(provider.dispose);

    await provider.loadTopics();
    final topic = await provider.saveTopic(topicName: 'My list');
    expect(topic.name, 'My list');
    expect(provider.topics, contains(topic));

    await provider.loadWords(topicId: topic.id);
    final word = await provider.saveWord(
      topicId: topic.id,
      word: 'allocate',
      definition: 'phân bổ',
    );
    expect(provider.words.single.id, word.id);
    expect(provider.activeTopic?.vocabularyCount, 1);

    await provider.saveWord(
      vocabularyId: word.id,
      topicId: topic.id,
      word: 'allocate resources',
      definition: 'phân bổ nguồn lực',
    );
    expect(provider.words.single.word, 'allocate resources');

    await provider.deleteWord(word.id);
    expect(provider.words, isEmpty);
    expect(provider.activeTopic?.vocabularyCount, 0);

    await provider.deleteTopic(topic.id);
    // The fake repository starts with topic-a; deleting the newly-created
    // topic must not remove an unrelated pre-existing topic.
    expect(provider.topics.map((item) => item.id), ['topic-a']);
  });
}

class _FakePersonalVocabularyRepository implements PersonalVocabularyRepository {
  _FakePersonalVocabularyRepository({required String Function() currentUserId})
    : _currentUserId = currentUserId;

  final String Function() _currentUserId;
  final Map<String, Map<String, PersonalVocabularyTopic>> _topicsByUser = {
    'user-a': {
      'topic-a': const PersonalVocabularyTopic(id: 'topic-a', name: 'Account A', vocabularyCount: 0),
    },
  };
  final Map<String, Map<String, PersonalVocabularyWord>> _wordsByUser = {};
  int _sequence = 0;
  int resetCount = 0;

  Map<String, PersonalVocabularyTopic> get _topics =>
      _topicsByUser.putIfAbsent(_currentUserId(), () => <String, PersonalVocabularyTopic>{});
  Map<String, PersonalVocabularyWord> get _words =>
      _wordsByUser.putIfAbsent(_currentUserId(), () => <String, PersonalVocabularyWord>{});

  @override
  void resetForUserScopeChange() => resetCount++;

  @override
  Future<List<PersonalVocabularyTopic>> listTopics({String? keyword}) async =>
      _topics.values.where((item) => keyword == null || item.name.contains(keyword)).toList();

  @override
  Future<PersonalVocabularyTopic> getTopic(String topicId) async => _topics[topicId]!;

  @override
  Future<PersonalVocabularyTopic> createTopic(String topicName) async {
    final topic = PersonalVocabularyTopic(id: 'topic-${++_sequence}', name: topicName, vocabularyCount: 0);
    _topics[topic.id] = topic;
    return topic;
  }

  @override
  Future<PersonalVocabularyTopic> updateTopic({required String topicId, required String topicName}) async {
    final current = _topics[topicId]!;
    final updated = PersonalVocabularyTopic(id: topicId, name: topicName, vocabularyCount: current.vocabularyCount);
    _topics[topicId] = updated;
    return updated;
  }

  @override
  Future<void> deleteTopic(String topicId) async {
    _topics.remove(topicId);
    _words.removeWhere((_, item) => item.topicId == topicId);
  }

  @override
  Future<List<PersonalVocabularyWord>> listWords({required String topicId, String? keyword}) async =>
      _words.values.where((item) => item.topicId == topicId &&
          (keyword == null || item.word.contains(keyword) || item.definition.contains(keyword))).toList();

  @override
  Future<PersonalVocabularyWord> getWord(String vocabularyId) async => _words[vocabularyId]!;

  @override
  Future<PersonalVocabularyWord> createWord({required String topicId, required String word, required String definition, String? phonetic, String? example}) async {
    final created = PersonalVocabularyWord(id: 'word-${++_sequence}', topicId: topicId, word: word, definition: definition, phonetic: phonetic, example: example);
    _words[created.id] = created;
    return created;
  }

  @override
  Future<PersonalVocabularyWord> updateWord({required String vocabularyId, String? topicId, String? word, String? definition, String? phonetic, String? example}) async {
    final current = _words[vocabularyId]!;
    final updated = PersonalVocabularyWord(
      id: vocabularyId,
      topicId: topicId ?? current.topicId,
      word: word ?? current.word,
      definition: definition ?? current.definition,
      phonetic: phonetic,
      example: example,
    );
    _words[vocabularyId] = updated;
    return updated;
  }

  @override
  Future<void> deleteWord(String vocabularyId) async { _words.remove(vocabularyId); }
}
