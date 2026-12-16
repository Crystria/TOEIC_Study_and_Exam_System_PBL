enum StudentVocabularyStatus { unlearned, forgot, uncertain, mastered }

/// Query accepted by Student Vocabulary topic and favorites endpoints.
/// Backend SearchQuery defaults to page=1 and size=20.
class StudentVocabularyPageQueryDto {
  const StudentVocabularyPageQueryDto({
    this.page = 1,
    this.size = 20,
    this.keyword,
  });

  final int page;
  final int size;
  final String? keyword;

  Map<String, dynamic> toQueryParameters() {
    if (page < 1) {
      throw ArgumentError.value(page, 'page', 'Page must be at least 1.');
    }
    if (size < 1 || size > 50) {
      throw ArgumentError.value(size, 'size', 'Page size must be 1-50.');
    }
    final normalizedKeyword = keyword?.trim();
    if (normalizedKeyword != null && normalizedKeyword.length > 255) {
      throw ArgumentError.value(
        keyword,
        'keyword',
        'Keyword must not exceed 255 characters.',
      );
    }
    return {
      'page': page,
      'size': size,
      if (normalizedKeyword != null && normalizedKeyword.isNotEmpty)
        'keyword': normalizedKeyword,
    };
  }
}

/// Query accepted by the topic-scoped Student Vocabulary words endpoint.
class StudentVocabularyWordsQueryDto extends StudentVocabularyPageQueryDto {
  const StudentVocabularyWordsQueryDto({
    super.page = 1,
    super.size = 20,
    super.keyword,
    this.status,
  });

  final StudentVocabularyStatus? status;

  @override
  Map<String, dynamic> toQueryParameters() {
    final parameters = super.toQueryParameters();
    if (status != null) parameters['status'] = status!.name;
    return parameters;
  }
}
