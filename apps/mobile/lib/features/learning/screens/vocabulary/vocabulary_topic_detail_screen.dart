import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:toeic_mobile/features/learning/providers/vocabulary_topic_provider.dart';

import '../../../../shared/widgets/app_card.dart';
import '../../../../theme/app_colors.dart';
import '../../models/student_vocabulary_models.dart';
import '../../providers/student_vocabulary_library_provider.dart';
import '../../requests/student_vocabulary_requests.dart';
import 'flashcard_session_screen.dart';
import 'flashcard_session_start_dialog.dart';
import 'vocabulary_word_detail_screen.dart';

class VocabularyTopicDetailScreen extends StatefulWidget {
  const VocabularyTopicDetailScreen({super.key, required this.topicId});

  final String topicId;

  @override
  State<VocabularyTopicDetailScreen> createState() =>
      _VocabularyTopicDetailScreenState();
}

class _VocabularyTopicDetailScreenState
    extends State<VocabularyTopicDetailScreen> {
  late final TextEditingController _searchController;
  StudentVocabularyStatus? _filter;

  @override
  void initState() {
    super.initState();
    _searchController = TextEditingController();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final library = context.read<StudentVocabularyLibraryProvider>();
      library.loadTopic(widget.topicId);
      library.loadWords(
        topicId: widget.topicId,
        page: 1,
        keyword: '',
        status: null,
      );
    });
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _search() async {
    await context.read<StudentVocabularyLibraryProvider>().loadWords(
      topicId: widget.topicId,
      page: 1,
      keyword: _searchController.text,
      status: _filter,
    );
  }

  Future<void> _changeFilter(StudentVocabularyStatus? value) async {
    setState(() => _filter = value);
    await context.read<StudentVocabularyLibraryProvider>().loadWords(
      topicId: widget.topicId,
      page: 1,
      keyword: _searchController.text,
      status: value,
    );
  }

  Future<void> _toggleFavorite(StudentVocabularyTopic topic) async {
    try {
      await context.read<StudentVocabularyLibraryProvider>().setTopicFavorite(
        topicId: topic.id,
        favorite: !topic.favorite,
      );
      if (!mounted) return;
      await context.read<VocabularyTopicsProvider>().loadTopics();
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Không thể cập nhật chủ đề yêu thích.')),
      );
    }
  }

  void _openWord(StudentVocabularyWord word) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => VocabularyWordDetailScreen(
          topicId: widget.topicId,
          wordId: word.id,
        ),
      ),
    );
  }

  Future<void> _openFlashcards(StudentVocabularyTopic topic) async {
    final config = await showFlashcardSessionStartDialog(context: context);
    if (!mounted || config == null) return;

    await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => FlashcardSessionScreen(
          topicId: topic.id,
          topicName: topic.name,
          mode: config.mode,
          limit: config.limit,
        ),
      ),
    );
    if (!mounted) return;

    // Flashcard progress is written by Backend Session endpoints. Refresh the
    // authoritative per-user topic and word snapshots after returning.
    await context.read<StudentVocabularyLibraryProvider>().loadTopic(topic.id);
    await context.read<StudentVocabularyLibraryProvider>().loadWords(
      topicId: topic.id,
      page: 1,
      keyword: _searchController.text,
      status: _filter,
    );
    await context.read<VocabularyTopicsProvider>().refreshProgress();
  }

  @override
  Widget build(BuildContext context) {
    final library = context.watch<StudentVocabularyLibraryProvider>();
    final topic = library.topic?.id == widget.topicId ? library.topic : null;
    final wordsPage = library.wordsPage;

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: Text(topic?.name ?? 'Chi tiết chủ đề'),
        backgroundColor: Colors.white,
        foregroundColor: AppColors.slate900,
        elevation: 0,
        actions: [
          if (topic != null)
            IconButton(
              tooltip: topic.favorite ? 'Bỏ yêu thích' : 'Thêm yêu thích',
              onPressed: library.favoriteTopicPendingIds.contains(topic.id)
                  ? null
                  : () => _toggleFavorite(topic),
              icon: Icon(
                topic.favorite ? Icons.favorite : Icons.favorite_border,
                color: topic.favorite ? AppColors.danger : AppColors.slate500,
              ),
            ),
        ],
      ),
      body: SafeArea(
        child:
            library.topicStatus == VocabularyLibraryLoadStatus.loading &&
                topic == null
            ? const Center(child: CircularProgressIndicator())
            : library.topicStatus == VocabularyLibraryLoadStatus.error &&
                  topic == null
            ? _ErrorView(
                message: library.topicError ?? 'Không thể tải chủ đề.',
                onRetry: () => library.loadTopic(widget.topicId),
              )
            : topic == null
            ? const Center(child: CircularProgressIndicator())
            : ListView(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
                children: [
                  AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          topic.name,
                          style: const TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w800,
                            color: AppColors.slate900,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            _ProgressMetric(
                              value: '${topic.progress.total}',
                              label: 'Tổng từ',
                            ),
                            _ProgressMetric(
                              value: '${topic.progress.learned}',
                              label: 'Đã học',
                            ),
                            _ProgressMetric(
                              value: '${topic.progress.due}',
                              label: 'Cần ôn',
                            ),
                            _ProgressMetric(
                              value: '${topic.progress.mastered}',
                              label: 'Đã thuộc',
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(99),
                          child: LinearProgressIndicator(
                            value: topic.progress.total == 0
                                ? 0
                                : (topic.progress.learned /
                                          topic.progress.total)
                                      .clamp(0.0, 1.0)
                                      .toDouble(),
                            minHeight: 7,
                            backgroundColor: AppColors.border,
                          ),
                        ),
                        const SizedBox(height: 14),
                        SizedBox(
                          width: double.infinity,
                          child: ElevatedButton.icon(
                            onPressed: () => _openFlashcards(topic),
                            icon: const Icon(Icons.style_outlined),
                            label: const Text('Học bằng Flashcard'),
                          ),
                        ),
                        if (library.topicVisitError != null) ...[
                          const SizedBox(height: 8),
                          Text(
                            library.topicVisitError!,
                            style: const TextStyle(color: AppColors.danger),
                          ),
                          TextButton(
                            onPressed: library.retryTopicVisit,
                            child: const Text('Thử lưu lịch sử xem lại'),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: 18),
                  const Text(
                    'Danh sách từ vựng',
                    style: TextStyle(
                      fontSize: 17,
                      fontWeight: FontWeight.w800,
                      color: AppColors.slate900,
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _searchController,
                    textInputAction: TextInputAction.search,
                    onSubmitted: (_) => _search(),
                    decoration: InputDecoration(
                      hintText: 'Tìm từ hoặc nghĩa…',
                      prefixIcon: const Icon(Icons.search),
                      suffixIcon: IconButton(
                        tooltip: 'Tìm kiếm',
                        onPressed: _search,
                        icon: const Icon(Icons.arrow_forward),
                      ),
                      filled: true,
                      fillColor: Colors.white,
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: const BorderSide(color: AppColors.border),
                      ),
                      enabledBorder: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12),
                        borderSide: const BorderSide(color: AppColors.border),
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  DropdownButtonFormField<StudentVocabularyStatus?>(
                    value: _filter,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Lọc theo trạng thái học',
                      filled: true,
                      fillColor: Colors.white,
                      border: OutlineInputBorder(),
                    ),
                    items: const [
                      DropdownMenuItem<StudentVocabularyStatus?>(
                        value: null,
                        child: Text('Tất cả'),
                      ),
                      DropdownMenuItem(
                        value: StudentVocabularyStatus.unlearned,
                        child: Text('Chưa học'),
                      ),
                      DropdownMenuItem(
                        value: StudentVocabularyStatus.forgot,
                        child: Text('Chưa thuộc'),
                      ),
                      DropdownMenuItem(
                        value: StudentVocabularyStatus.uncertain,
                        child: Text('Mơ hồ'),
                      ),
                      DropdownMenuItem(
                        value: StudentVocabularyStatus.mastered,
                        child: Text('Đã thuộc'),
                      ),
                    ],
                    onChanged: _changeFilter,
                  ),
                  const SizedBox(height: 12),
                  if (library.wordsStatus ==
                          VocabularyLibraryLoadStatus.loading &&
                      wordsPage == null)
                    const Center(child: CircularProgressIndicator())
                  else if (library.wordsStatus ==
                          VocabularyLibraryLoadStatus.error &&
                      wordsPage == null)
                    _ErrorView(
                      message: library.wordsError ?? 'Không thể tải từ vựng.',
                      onRetry: _search,
                    )
                  else if (wordsPage == null || wordsPage.items.isEmpty)
                    const _EmptyView(message: 'Không có từ vựng phù hợp.')
                  else ...[
                    ...wordsPage.items.map(
                      (item) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: _WordListCard(
                          word: item,
                          favoriteBusy: library.favoriteWordPendingIds.contains(
                            item.id,
                          ),
                          onOpen: () => _openWord(item),
                          onFavorite: () async {
                            try {
                              await library.setWordFavorite(
                                wordId: item.id,
                                favorite: !item.favorite,
                              );
                            } catch (_) {
                              if (!mounted) return;
                              ScaffoldMessenger.of(context).showSnackBar(
                                const SnackBar(
                                  content: Text(
                                    'Không thể cập nhật từ yêu thích.',
                                  ),
                                ),
                              );
                            }
                          },
                        ),
                      ),
                    ),
                    _PaginationControls(
                      page: wordsPage.page,
                      totalPages: wordsPage.totalPages,
                      onPrevious: () => library.loadWords(
                        topicId: widget.topicId,
                        page: wordsPage.page - 1,
                        keyword: _searchController.text,
                        status: _filter,
                      ),
                      onNext: () => library.loadWords(
                        topicId: widget.topicId,
                        page: wordsPage.page + 1,
                        keyword: _searchController.text,
                        status: _filter,
                      ),
                    ),
                  ],
                  if (library.wordsStatus ==
                      VocabularyLibraryLoadStatus.loading)
                    const LinearProgressIndicator(minHeight: 2),
                ],
              ),
      ),
    );
  }
}

class _ProgressMetric extends StatelessWidget {
  const _ProgressMetric({required this.value, required this.label});

  final String value;
  final String label;

  @override
  Widget build(BuildContext context) => Expanded(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          value,
          style: const TextStyle(
            fontSize: 17,
            fontWeight: FontWeight.w800,
            color: AppColors.slate900,
          ),
        ),
        Text(
          label,
          style: const TextStyle(fontSize: 11, color: AppColors.slate500),
        ),
      ],
    ),
  );
}

class _WordListCard extends StatelessWidget {
  const _WordListCard({
    required this.word,
    required this.favoriteBusy,
    required this.onOpen,
    required this.onFavorite,
  });

  final StudentVocabularyWord word;
  final bool favoriteBusy;
  final VoidCallback onOpen;
  final VoidCallback onFavorite;

  @override
  Widget build(BuildContext context) => AppCard(
    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
    child: Row(
      children: [
        Expanded(
          child: InkWell(
            onTap: onOpen,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    word.word,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: AppColors.slate900,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    word.definition,
                    style: const TextStyle(
                      fontSize: 13,
                      color: AppColors.slate700,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    _wordStatus(word),
                    style: const TextStyle(
                      fontSize: 11,
                      color: AppColors.slate500,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
        IconButton(
          tooltip: word.favorite ? 'Bỏ yêu thích' : 'Thêm yêu thích',
          onPressed: favoriteBusy ? null : onFavorite,
          icon: Icon(
            word.favorite ? Icons.favorite : Icons.favorite_border,
            color: word.favorite ? AppColors.danger : AppColors.slate400,
          ),
        ),
        IconButton(
          tooltip: 'Xem chi tiết',
          onPressed: onOpen,
          icon: const Icon(Icons.chevron_right),
        ),
      ],
    ),
  );
}

String _wordStatus(StudentVocabularyWord word) {
  final learned = word.learned ? 'Đã học' : 'Chưa học';
  final quality = word.quality == null
      ? ''
      : word.quality == 5
      ? ' · Đã thuộc'
      : word.quality! >= 3
      ? ' · Mơ hồ'
      : ' · Chưa thuộc';
  return '$learned$quality${word.viewed ? ' · Đã xem' : ''}';
}

class _PaginationControls extends StatelessWidget {
  const _PaginationControls({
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

class _ErrorView extends StatelessWidget {
  const _ErrorView({required this.message, required this.onRetry});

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

class _EmptyView extends StatelessWidget {
  const _EmptyView({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(24),
    child: Center(
      child: Text(
        message,
        textAlign: TextAlign.center,
        style: const TextStyle(color: AppColors.slate500),
      ),
    ),
  );
}
