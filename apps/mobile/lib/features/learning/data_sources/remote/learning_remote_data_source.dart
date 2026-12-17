import '../learning_content_data_source.dart';

/// Contract for the Backend Learning content and progress adapter.
///
/// Flashcard Session transport is defined by its own data-source contract.
abstract interface class LearningRemoteDataSource
    implements LearningContentDataSource {}
