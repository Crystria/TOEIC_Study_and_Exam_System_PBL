import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:toeic_mobile/core/config/app_config.dart';
import 'package:toeic_mobile/core/network/api_client.dart';
import 'package:toeic_mobile/core/storage/token_storage.dart';
import 'package:toeic_mobile/features/learning/data_sources/remote/api_student_vocabulary_data_source.dart';
import 'package:toeic_mobile/features/learning/requests/student_vocabulary_requests.dart';
import 'package:toeic_mobile/features/learning/services/student_vocabulary_api_service.dart';

void main() {
  late ApiClient client;
  late _RecordingAdapter adapter;
  late StudentVocabularyApiService service;

  setUp(() {
    adapter = _RecordingAdapter((_) async => _jsonResponse(_topicPage));

    client = ApiClient(
      config: AppConfig(
        environment: AppEnvironment.development,
        baseUrl: 'https://api.example.test/api/v1',
        apiEnabled: true,
      ),
      tokenStorage: TokenStorage(secureStore: _MemorySecureStore()),
      adapter: adapter,
    );

    service = StudentVocabularyApiService(client: client);
  });

  tearDown(() => client.close(force: true));

  test('listTopics uses the learner endpoint and parses the page', () async {
    final result = await service.listTopics(
      query: const StudentVocabularyPageQueryDto(page: 1, size: 10),
    );

    expect(result.items, hasLength(1));
    expect(adapter.lastRequest?.method, 'GET');
    expect(
      adapter.lastRequest?.uri.path,
      '/api/v1/learning/student-vocabulary/topics',
    );
    expect(adapter.lastRequest?.uri.queryParameters, {
      'page': '1',
      'size': '10',
    });
  });

  test('listWords sends status and keyword query values', () async {
    adapter.responseFactory = (_) async => _jsonResponse(_wordPage);

    final result = await service.listWords(
      topicId: 'topic-1',
      query: const StudentVocabularyWordsQueryDto(
        keyword: '  negotiate ',
        status: StudentVocabularyStatus.forgot,
      ),
    );

    expect(result.items.single.vocabularyId, 'word-1');
    expect(
      adapter.lastRequest?.uri.path,
      '/api/v1/learning/student-vocabulary/topics/topic-1/words',
    );
    expect(adapter.lastRequest?.uri.queryParameters['status'], 'forgot');
    expect(adapter.lastRequest?.uri.queryParameters['keyword'], 'negotiate');
  });

  test('favorite mutation uses PUT/DELETE and accepts HTTP 204', () async {
    adapter.responseFactory = (_) async => _emptyResponse(204);

    await service.setTopicFavorite(topicId: 'topic-1', favorite: true);

    expect(adapter.lastRequest?.method, 'PUT');
    expect(
      adapter.lastRequest?.uri.path,
      '/api/v1/learning/student-vocabulary/favorites/topics/topic-1',
    );

    await service.setTopicFavorite(topicId: 'topic-1', favorite: false);

    expect(adapter.lastRequest?.method, 'DELETE');
  });

  test('rejects a non-204 response for a no-content mutation', () async {
    adapter.responseFactory = (_) async => _emptyResponse(200);

    await expectLater(service.visitTopic('topic-1'), throwsFormatException);
  });

  test(
    'remote DataSource delegates to the Student Vocabulary service',
    () async {
      final source = ApiStudentVocabularyDataSource(service: service);

      final result = await source.listTopics(
        query: const StudentVocabularyPageQueryDto(),
      );

      expect(result.items.single.topicId, 'topic-1');
      expect(
        adapter.lastRequest?.uri.path,
        '/api/v1/learning/student-vocabulary/topics',
      );
    },
  );
}

final Map<String, Object?> _topicPage = {
  'items': [
    {
      'topicId': 'topic-1',
      'topicName': 'Business',
      'vocabularyCount': 1,
      'favorite': false,
      'progress': {'total': 1, 'learned': 0, 'due': 0, 'mastered': 0},
    },
  ],
  'total': 1,
  'page': 1,
  'size': 20,
  'totalPages': 1,
};

final Map<String, Object?> _wordPage = {
  'items': [
    {
      'vocabularyId': 'word-1',
      'topicId': 'topic-1',
      'word': 'negotiate',
      'phonetic': '/nɪˈɡəʊʃieɪt/',
      'partOfSpeech': 'verb',
      'definition': 'đàm phán',
      'englishDefinition': 'to discuss an agreement',
      'example': 'They negotiated a contract.',
      'audioUrl': null,
      'imageUrl': null,
      'favorite': false,
      'viewed': false,
      'learned': false,
      'quality': null,
    },
  ],
  'total': 1,
  'page': 1,
  'size': 20,
  'totalPages': 1,
};

ResponseBody _jsonResponse(Object? value) => ResponseBody.fromString(
  jsonEncode(value),
  200,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

ResponseBody _emptyResponse(int statusCode) => ResponseBody.fromString(
  '',
  statusCode,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

class _RecordingAdapter implements HttpClientAdapter {
  _RecordingAdapter(this.responseFactory);

  Future<ResponseBody> Function(RequestOptions options) responseFactory;
  RequestOptions? lastRequest;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    lastRequest = options;
    return responseFactory(options);
  }

  @override
  void close({bool force = false}) {}
}

class _MemorySecureStore implements SecureKeyValueStore {
  final Map<String, String> _values = {};

  @override
  Future<String?> read({required String key}) async => _values[key];

  @override
  Future<void> write({required String key, required String value}) async {
    _values[key] = value;
  }

  @override
  Future<void> delete({required String key}) async {
    _values.remove(key);
  }
}
