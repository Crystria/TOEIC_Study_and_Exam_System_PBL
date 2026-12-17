import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/features/learning/models/flashcard_session_dtos.dart';

void main() {
  test('parses variable-length session and 2–4 quiz options', () {
    final session = FlashcardSessionDto.fromObject(_sessionJson(cardCount: 3));
    expect(session.scope, 'SHARED');
    expect(session.mode, FlashcardSessionMode.newWords);
    expect(session.vocabularies, hasLength(3));
    expect(session.quiz, hasLength(3));
    expect(session.quiz[0].options, hasLength(2));
    expect(session.quiz[1].options, hasLength(4));
    expect(
      session.quiz[0].direction,
      FlashcardQuizDirection.meaningConfirmation,
    );
    expect(session.quiz[1].direction, FlashcardQuizDirection.wordToMeaning);
    expect(session.reviews.single.quality, 3);
  });

  test('does not impose the legacy five-card limit', () {
    final session = FlashcardSessionDto.fromObject(_sessionJson(cardCount: 12));
    expect(session.vocabularies, hasLength(12));
    expect(session.quiz, hasLength(12));
  });

  test('parses Backend-scored result for a completed session', () {
    final json = _sessionJson(cardCount: 2)
      ..['status'] = 'COMPLETED'
      ..['result'] = {
        'status': 'COMPLETED',
        'sessionId': _uuid(500),
        'operationId': _uuid(900),
        'quizScore': 1,
        'quizTotal': 2,
        'completedAt': '2026-12-17T08:15:00.000Z',
        'answers': [
          {
            'questionId': _uuid(200),
            'selectedOption': 'A',
            'correctOption': 'A',
            'isCorrect': true,
          },
          {
            'questionId': _uuid(201),
            'selectedOption': 'B',
            'correctOption': 'C',
            'isCorrect': false,
          },
        ],
      };

    final session = FlashcardSessionDto.fromObject(json);
    expect(session.status, FlashcardSessionStatus.completed);
    expect(session.result?.quizScore, 1);
    expect(session.result?.answers, hasLength(2));
  });

  test('rejects quiz choices outside 2–4 options', () {
    final json = _sessionJson(cardCount: 1);
    (json['quiz'] as List).first['options'] = [
      {'code': 'A', 'text': 'Có'},
    ];
    expect(() => FlashcardSessionDto.fromObject(json), throwsFormatException);
  });

  test('accepts PERSONAL scope for private vocabulary sessions', () {
    final json = _sessionJson(cardCount: 1)..['scope'] = 'PERSONAL';
    expect(FlashcardSessionDto.fromObject(json).scope, 'PERSONAL');
  });
}

Map<String, dynamic> _sessionJson({required int cardCount}) {
  final vocabularies = List.generate(
    cardCount,
    (index) => {
      'vocabularyId': _uuid(index + 1),
      'topicId': _uuid(100),
      'word': 'word-$index',
      'phonetic': '/wɜːd/',
      'definition': 'meaning-$index',
      'example': 'Example $index',
      'audioUrl': '',
      'imageUrl': '',
      'partOfSpeech': 'noun',
      'englishDefinition': 'Definition $index',
    },
  );
  final quiz = List.generate(
    cardCount,
    (index) => {
      'questionId': _uuid(index + 200),
      'vocabularyId': _uuid(index + 1),
      'prompt': 'Question $index',
      'direction': index.isEven ? 'MEANING_CONFIRMATION' : 'WORD_TO_MEANING',
      'options': index.isEven
          ? [
              {'code': 'A', 'text': 'Có'},
              {'code': 'B', 'text': 'Không'},
            ]
          : [
              {'code': 'A', 'text': 'A'},
              {'code': 'B', 'text': 'B'},
              {'code': 'C', 'text': 'C'},
              {'code': 'D', 'text': 'D'},
            ],
    },
  );
  return {
    'sessionId': _uuid(500),
    'topicId': _uuid(100),
    'scope': 'SHARED',
    'mode': 'NEW',
    'status': 'IN_PROGRESS',
    'startedAt': '2026-12-17T08:00:00.000Z',
    'expiresAt': '2026-12-18T08:00:00.000Z',
    'vocabularies': vocabularies,
    'quiz': quiz,
    'reviews': [
      {'vocabularyId': _uuid(1), 'quality': 3},
    ],
  };
}

String _uuid(int value) =>
    '00000000-0000-4000-8000-${value.toString().padLeft(12, '0')}';
