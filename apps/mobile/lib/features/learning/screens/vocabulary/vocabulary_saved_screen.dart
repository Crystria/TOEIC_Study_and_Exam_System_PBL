import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../../shared/widgets/app_card.dart';
import '../../../../theme/app_colors.dart';
import '../../models/student_vocabulary_models.dart';
import '../../providers/student_vocabulary_library_provider.dart';
import '../../providers/vocabulary_topic_provider.dart';
import 'vocabulary_topic_detail_screen.dart';
import 'vocabulary_word_detail_screen.dart';

class VocabularySavedScreen extends StatefulWidget {
  const VocabularySavedScreen({super.key, this.initialTabIndex = 0});

  /// 0 = recent, 1 = favorite topics, 2 = favorite words.
  final int initialTabIndex;

  @override
  State<VocabularySavedScreen> createState() => _VocabularySavedScreenState();
}

class _VocabularySavedScreenState extends State<VocabularySavedScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final provider = context.read<StudentVocabularyLibraryProvider>();
      provider.loadRecentTopics();
      provider.loadFavoriteTopics();
      provider.loadFavoriteWords();
    });
  }

  @override
  Widget build(BuildContext context) => DefaultTabController(
    length: 3,
    initialIndex: widget.initialTabIndex.clamp(0, 2).toInt(),
    child: Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: const Text('Đã lưu'),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.slate900,
        elevation: 0,
        bottom: const TabBar(
          labelColor: AppColors.brand,
          unselectedLabelColor: AppColors.slate500,
          tabs: [
            Tab(text: 'Gần đây'),
            Tab(text: 'Chủ đề'),
            Tab(text: 'Từ vựng'),
          ],
        ),
      ),
      body: const TabBarView(
        children: [
          _RecentTopicsTab(),
          _FavoriteTopicsTab(),
          _FavoriteWordsTab(),
        ],
      ),
    ),
  );
}

class _RecentTopicsTab extends StatelessWidget {
  const _RecentTopicsTab();

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<StudentVocabularyLibraryProvider>();
    if (provider.recentStatus == VocabularyLibraryLoadStatus.loading &&
        provider.recentTopics.isEmpty) {
      return const Center(child: CircularProgressIndicator());
    }
    if (provider.recentStatus == VocabularyLibraryLoadStatus.error &&
        provider.recentTopics.isEmpty) {
      return _SavedError(
        message: provider.recentError ?? 'Không thể tải lịch sử xem.',
        onRetry: provider.loadRecentTopics,
      );
    }
    if (provider.recentTopics.isEmpty) {
      return const _SavedEmpty(message: 'Chưa có chủ đề từ vựng vừa xem.');
    }

    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: provider.recentTopics.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (context, index) {
        final item = provider.recentTopics[index];
        return AppCard(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(
            children: [
              Expanded(
                child: InkWell(
                  onTap: () => _openRecent(context, item),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.name,
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            color: AppColors.slate900,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          item.lastWord == null
                              ? 'Chưa xem chi tiết từ nào'
                              : 'Đang xem: ${item.lastWord!.word}',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.slate500,
                          ),
                        ),
                        if (item.resumeUnavailable)
                          const Text(
                            'Từ đã xem trước đây không còn khả dụng.',
                            style: TextStyle(
                              fontSize: 11,
                              color: AppColors.warning,
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
              IconButton(
                tooltip: 'Ẩn khỏi lịch sử',
                onPressed: provider.recentPendingIds.contains(item.topicId)
                    ? null
                    : () async {
                        try {
                          await provider.hideRecentTopic(item.topicId);
                        } catch (_) {
                          if (!context.mounted) return;
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                              content: Text('Không thể ẩn lịch sử xem.'),
                            ),
                          );
                        }
                      },
                icon: const Icon(
                  Icons.visibility_off_outlined,
                  color: AppColors.slate500,
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  void _openRecent(BuildContext context, StudentVocabularyRecentTopic item) {
    final lastWord = item.lastWord;
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => lastWord == null || item.resumeUnavailable
            ? VocabularyTopicDetailScreen(topicId: item.topicId)
            : VocabularyWordDetailScreen(
                topicId: item.topicId,
                wordId: lastWord.vocabularyId,
              ),
      ),
    );
  }
}

class _FavoriteTopicsTab extends StatelessWidget {
  const _FavoriteTopicsTab();

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<StudentVocabularyLibraryProvider>();
    final page = provider.favoriteTopicsPage;
    if (provider.favoriteTopicsStatus == VocabularyLibraryLoadStatus.loading &&
        page == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (provider.favoriteTopicsStatus == VocabularyLibraryLoadStatus.error &&
        page == null) {
      return _SavedError(
        message:
            provider.favoriteTopicsError ?? 'Không thể tải chủ đề yêu thích.',
        onRetry: () => provider.loadFavoriteTopics(),
      );
    }
    if (page == null || page.items.isEmpty) {
      return const _SavedEmpty(message: 'Bạn chưa lưu chủ đề yêu thích nào.');
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        ...page.items.map(
          (topic) => Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: AppCard(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              child: Row(
                children: [
                  Expanded(
                    child: InkWell(
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) =>
                              VocabularyTopicDetailScreen(topicId: topic.id),
                        ),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              topic.name,
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                color: AppColors.slate900,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${topic.progress.learned}/${topic.progress.total} đã học · '
                              '${topic.progress.due} cần ôn · '
                              '${topic.progress.mastered} đã thuộc',
                              style: const TextStyle(
                                fontSize: 12,
                                color: AppColors.slate500,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Bỏ yêu thích',
                    onPressed:
                        provider.favoriteTopicPendingIds.contains(topic.id)
                        ? null
                        : () async {
                            try {
                              await provider.setTopicFavorite(
                                topicId: topic.id,
                                favorite: false,
                              );
                              if (!context.mounted) return;
                              await context
                                  .read<VocabularyTopicsProvider>()
                                  .loadTopics();
                            } catch (_) {
                              if (!context.mounted) return;
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text('Không thể bỏ yêu thích.'),
                                ),
                              );
                            }
                          },
                    icon: const Icon(Icons.favorite, color: AppColors.danger),
                  ),
                ],
              ),
            ),
          ),
        ),
        _SavedPagination(
          page: page.page,
          totalPages: page.totalPages,
          onPrevious: () => provider.loadFavoriteTopics(page: page.page - 1),
          onNext: () => provider.loadFavoriteTopics(page: page.page + 1),
        ),
      ],
    );
  }
}

class _FavoriteWordsTab extends StatelessWidget {
  const _FavoriteWordsTab();

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<StudentVocabularyLibraryProvider>();
    final page = provider.favoriteWordsPage;
    if (provider.favoriteWordsStatus == VocabularyLibraryLoadStatus.loading &&
        page == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (provider.favoriteWordsStatus == VocabularyLibraryLoadStatus.error &&
        page == null) {
      return _SavedError(
        message: provider.favoriteWordsError ?? 'Không thể tải từ yêu thích.',
        onRetry: () => provider.loadFavoriteWords(),
      );
    }
    if (page == null || page.items.isEmpty) {
      return const _SavedEmpty(message: 'Bạn chưa lưu từ vựng yêu thích nào.');
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        ...page.items.map((word) {
          final topicId = _topicIdForWord(word);
          return Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: AppCard(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
              child: Row(
                children: [
                  Expanded(
                    child: InkWell(
                      onTap: topicId == null
                          ? null
                          : () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => VocabularyWordDetailScreen(
                                  topicId: topicId,
                                  wordId: word.id,
                                ),
                              ),
                            ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              word.word,
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                color: AppColors.slate900,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              word.definition,
                              style: const TextStyle(
                                fontSize: 12,
                                color: AppColors.slate500,
                              ),
                            ),
                            if (topicId == null)
                              const Text(
                                'Chưa có chủ đề để mở chi tiết từ này.',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: AppColors.warning,
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Bỏ yêu thích',
                    onPressed: provider.favoriteWordPendingIds.contains(word.id)
                        ? null
                        : () async {
                            try {
                              await provider.setWordFavorite(
                                wordId: word.id,
                                favorite: false,
                              );
                            } catch (_) {
                              if (!context.mounted) return;
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text('Không thể bỏ yêu thích.'),
                                ),
                              );
                            }
                          },
                    icon: const Icon(Icons.favorite, color: AppColors.danger),
                  ),
                ],
              ),
            ),
          );
        }),
        _SavedPagination(
          page: page.page,
          totalPages: page.totalPages,
          onPrevious: () => provider.loadFavoriteWords(page: page.page - 1),
          onNext: () => provider.loadFavoriteWords(page: page.page + 1),
        ),
      ],
    );
  }
}

String? _topicIdForWord(StudentVocabularyWord word) {
  // Prefer the authoritative many-to-many membership list over the legacy
  // primary topicId, which may not represent a current student-library link.
  final memberships = word.topics;
  if (memberships != null && memberships.isNotEmpty) {
    return memberships.first.topicId;
  }
  final ids = word.topicIds;
  if (ids != null && ids.isNotEmpty) return ids.first;
  final primary = word.topicId;
  if (primary != null && primary.isNotEmpty) return primary;
  return null;
}

class _SavedPagination extends StatelessWidget {
  const _SavedPagination({
    required this.page,
    required this.totalPages,
    required this.onPrevious,
    required this.onNext,
  });

  final int page;
  final int totalPages;
  final VoidCallback onPrevious;
  final VoidCallback onNext;

  @override
  Widget build(BuildContext context) {
    if (totalPages <= 1) return const SizedBox.shrink();
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        IconButton(
          onPressed: page > 1 ? onPrevious : null,
          icon: const Icon(Icons.chevron_left),
        ),
        Text('Trang $page/$totalPages'),
        IconButton(
          onPressed: page < totalPages ? onNext : null,
          icon: const Icon(Icons.chevron_right),
        ),
      ],
    );
  }
}

class _SavedEmpty extends StatelessWidget {
  const _SavedEmpty({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Text(
        message,
        textAlign: TextAlign.center,
        style: const TextStyle(color: AppColors.slate500),
      ),
    ),
  );
}

class _SavedError extends StatelessWidget {
  const _SavedError({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 10),
          ElevatedButton(onPressed: onRetry, child: const Text('Thử lại')),
        ],
      ),
    ),
  );
}
