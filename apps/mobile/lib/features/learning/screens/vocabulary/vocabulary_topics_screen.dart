import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../../shared/widgets/app_card.dart';
import '../../../../shared/widgets/progress_row.dart';
import '../../../../shared/widgets/stat_card.dart';
import '../../../../theme/app_colors.dart';
import '../../providers/review_select_words_provider.dart';
import '../../providers/vocabulary_provider.dart';
import '../../providers/vocabulary_topic_provider.dart';
import '../quiz/quick_quiz_launch_dialog.dart';
import '../quiz/quick_quiz_screen.dart';
import '../review/review_goal_settings_screen.dart';
import '../review/review_select_words_screen.dart';
import 'personal_vocabulary_screen.dart';
import 'vocabulary_saved_screen.dart';
import 'vocabulary_screen.dart';
import 'vocabulary_topic_detail_screen.dart';

class VocabularyTopicsScreen extends StatefulWidget {
  const VocabularyTopicsScreen({super.key});

  @override
  State<VocabularyTopicsScreen> createState() => _VocabularyTopicsScreenState();
}

class _VocabularyTopicsScreenState extends State<VocabularyTopicsScreen> {
  late final TextEditingController _topicSearchController;

  @override
  void initState() {
    super.initState();
    _topicSearchController = TextEditingController();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final provider = context.read<VocabularyTopicsProvider>();
      _topicSearchController.text = provider.topicKeyword;
      if (provider.status == TopicsStatus.idle ||
          provider.status == TopicsStatus.error) {
        provider.loadTopics();
      }
    });
  }

  @override
  void dispose() {
    _topicSearchController.dispose();
    super.dispose();
  }

  Future<void> _searchTopics() async {
    await context.read<VocabularyTopicsProvider>().searchTopics(
      _topicSearchController.text,
    );
  }

  Future<void> _onChangeGoal() async {
    final provider = context.read<VocabularyTopicsProvider>();
    final result = await Navigator.of(context).push<ReviewGoalSettingsResult>(
      MaterialPageRoute(
        builder: (_) => ReviewGoalSettingsScreen(
          initialGoal: provider.dailyGoal,
          initialRemindEnabled: provider.remindEnabled,
        ),
      ),
    );
    if (!mounted || result == null) return;
    try {
      await provider.saveReviewSettings(
        dailyGoal: result.dailyGoal,
        remindEnabled: result.remindEnabled,
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Không thể lưu cài đặt ôn từ. Vui lòng thử lại.'),
        ),
      );
    }
  }

  void _openReview(ReviewWordsSource source) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ReviewSelectWordsScreen(source: source),
      ),
    );
  }

  void _onOpenTopic(TopicSummary topic) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => VocabularyTopicDetailScreen(topicId: topic.id),
      ),
    );
  }

  void _onOpenRandom() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const VocabularyScreen(
          topicName: 'Từ ngẫu nhiên',
          mode: VocabularyLearningMode.random,
        ),
      ),
    );
  }

  void _onOpenSaved() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const VocabularySavedScreen()),
    );
  }

  void _onOpenPersonalVocabulary() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const PersonalVocabularyScreen()),
    );
  }

  Future<void> _onToggleFavorite(TopicSummary topic) async {
    try {
      await context.read<VocabularyTopicsProvider>().setTopicFavorite(
        topicId: topic.id,
        favorite: !topic.favorite,
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Không thể cập nhật chủ đề yêu thích.')),
      );
    }
  }

  Future<void> _onStartQuiz() async {
    final topics = context.read<VocabularyTopicsProvider>();
    await topics.refreshProgress();
    if (!mounted || !topics.dailyGoalCompleted) return;
    if (topics.topics.isEmpty) {
      await topics.loadTopics();
      if (!mounted) return;
    }

    final config = await QuickQuizLaunchDialog.show(
      context,
      topics: topics.topics,
    );
    if (!mounted || config == null) return;

    await Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (_) =>
            QuickQuizScreen(topicId: config.topicId, mode: config.mode),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<VocabularyTopicsProvider>();

    if ((provider.status == TopicsStatus.idle ||
            provider.status == TopicsStatus.loading) &&
        provider.topics.isEmpty) {
      return const Scaffold(
        backgroundColor: AppColors.bg,
        body: Center(child: CircularProgressIndicator()),
      );
    }

    if (provider.status == TopicsStatus.error && provider.topics.isEmpty) {
      return Scaffold(
        backgroundColor: AppColors.bg,
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(provider.errorMessage ?? 'Không thể tải dữ liệu.'),
                const SizedBox(height: 12),
                ElevatedButton(
                  onPressed: provider.loadTopics,
                  child: const Text('Thử lại'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    final progress = provider.dailyProgress;
    final percentage = (progress * 100).round();

    return Scaffold(
      backgroundColor: AppColors.bg,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Từ vựng',
                    style: TextStyle(
                      fontSize: 22,
                      fontWeight: FontWeight.w800,
                      color: AppColors.slate900,
                    ),
                  ),
                  Row(
                    children: [
                      Text(
                        '${provider.totalLearnedWords} từ đã học',
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.slate500,
                        ),
                      ),
                      IconButton(
                        tooltip: 'Lịch sử và yêu thích',
                        onPressed: _onOpenSaved,
                        icon: const Icon(Icons.bookmark_outline),
                      ),
                      IconButton(
                        tooltip: 'Từ vựng cá nhân',
                        onPressed: _onOpenPersonalVocabulary,
                        icon: const Icon(Icons.person_outline),
                      ),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 12),
              AppCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'Mục tiêu hôm nay',
                          style: TextStyle(
                            fontSize: 13,
                            color: AppColors.slate500,
                          ),
                        ),
                        GestureDetector(
                          onTap: _onChangeGoal,
                          child: const Text(
                            'Đổi mục tiêu',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: AppColors.brand,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '${provider.dailyLearned} / ${provider.dailyGoal} đã ôn',
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: AppColors.slate900,
                          ),
                        ),
                        Text(
                          '$percentage%',
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w700,
                            color: AppColors.brand,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(99),
                      child: LinearProgressIndicator(
                        value: progress,
                        minHeight: 6,
                        backgroundColor: AppColors.border,
                        valueColor: const AlwaysStoppedAnimation(
                          AppColors.brand,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              AppCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(
                          Icons.quiz_outlined,
                          color: provider.dailyGoalCompleted
                              ? AppColors.success
                              : AppColors.slate400,
                          size: 28,
                        ),
                        const SizedBox(width: 12),
                        const Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Quiz từ vựng hôm nay',
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.slate900,
                                ),
                              ),
                              SizedBox(height: 3),
                              Text(
                                'Quick Quiz gồm 5 câu hỏi theo chủ đề',
                                style: TextStyle(
                                  fontSize: 12,
                                  color: AppColors.slate500,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        onPressed: provider.dailyGoalCompleted
                            ? _onStartQuiz
                            : null,
                        icon: const Icon(Icons.play_arrow_rounded),
                        label: Text(
                          provider.dailyGoalCompleted
                              ? 'Bắt đầu Quiz'
                              : 'Hoàn thành mục tiêu để mở khóa',
                        ),
                      ),
                    ),
                    if (!provider.dailyGoalCompleted)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text(
                          'Còn ${provider.dailyGoal - provider.dailyLearned} từ để mở khóa Quiz.',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppColors.slate500,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              AppCard(
                child: InkWell(
                  onTap: _onOpenRandom,
                  borderRadius: BorderRadius.circular(16),
                  child: const Row(
                    children: [
                      Icon(
                        Icons.shuffle_rounded,
                        color: AppColors.purpleChipFg,
                        size: 28,
                      ),
                      SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Học từ ngẫu nhiên',
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: AppColors.slate900,
                              ),
                            ),
                            SizedBox(height: 3),
                            Text(
                              'Trộn từ vựng từ nhiều chủ đề trong một lượt học',
                              style: TextStyle(
                                fontSize: 12,
                                color: AppColors.slate500,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Icon(Icons.chevron_right, color: AppColors.slate400),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 20),
              const Text(
                'Ôn tập hôm nay',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                  color: AppColors.slate900,
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: StatCard(
                      value: '${provider.reviewCount}',
                      label: 'Từ ôn lại',
                      color: AppColors.brand,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: StatCard(
                      value: '${provider.newCount}',
                      label: 'Từ mới',
                      color: AppColors.success,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: StatCard(
                      value: '~${provider.estimateMinutes}',
                      label: 'Phút',
                      color: AppColors.purpleChipFg,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              AppCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Từ sẽ ôn hôm nay',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: AppColors.slate900,
                      ),
                    ),
                    const SizedBox(height: 8),
                    if (provider.todayPreview.isEmpty)
                      const Text(
                        'Chưa có từ đến hạn trong danh sách xem trước.',
                        style: TextStyle(color: AppColors.slate500),
                      ),
                    ...provider.todayPreview.map(
                      (item) => Padding(
                        padding: const EdgeInsets.only(bottom: 8),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              item.word,
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w600,
                                color: AppColors.slate900,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Flexible(
                              child: Text(
                                item.meaning,
                                textAlign: TextAlign.right,
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: AppColors.slate500,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              AppCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Ôn lại từ vựng',
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: AppColors.slate900,
                      ),
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      child: ElevatedButton.icon(
                        onPressed: () => _openReview(ReviewWordsSource.due),
                        icon: const Icon(Icons.calendar_month_outlined),
                        label: Text(
                          'Ôn từ đến hạn · ${provider.dueForReview} từ',
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        onPressed: () =>
                            _openReview(ReviewWordsSource.allLearned),
                        icon: const Icon(Icons.menu_book_outlined),
                        label: Text(
                          'Ôn tất cả từ đã học · '
                          '${provider.totalLearnedWords} từ',
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              AppCard(
                child: InkWell(
                  onTap: _onOpenPersonalVocabulary,
                  borderRadius: BorderRadius.circular(16),
                  child: const Row(
                    children: [
                      CircleAvatar(
                        backgroundColor: AppColors.blueChipBg,
                        child: Icon(
                          Icons.person_outline_rounded,
                          color: AppColors.brand,
                        ),
                      ),
                      SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Từ vựng cá nhân',
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w800,
                                color: AppColors.slate900,
                              ),
                            ),
                            SizedBox(height: 3),
                            Text(
                              'Tạo bộ từ riêng và ôn tập bằng Flashcard cá nhân',
                              style: TextStyle(
                                fontSize: 12,
                                color: AppColors.slate500,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Icon(
                        Icons.chevron_right_rounded,
                        color: AppColors.slate400,
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Chủ đề',
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w800,
                      color: AppColors.slate900,
                    ),
                  ),
                  Text(
                    '${provider.topics.length} chủ đề',
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.slate500,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _topicSearchController,
                textInputAction: TextInputAction.search,
                onSubmitted: (_) => _searchTopics(),
                decoration: InputDecoration(
                  hintText: 'Tìm chủ đề…',
                  prefixIcon: const Icon(Icons.search),
                  suffixIcon: IconButton(
                    tooltip: 'Tìm kiếm',
                    onPressed: _searchTopics,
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
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<TopicSortField>(
                      value: provider.topicSortField,
                      isExpanded: true,
                      decoration: const InputDecoration(
                        labelText: 'Sắp xếp theo',
                        filled: true,
                        fillColor: Colors.white,
                        border: OutlineInputBorder(),
                        contentPadding: EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 10,
                        ),
                      ),
                      items: const [
                        DropdownMenuItem(
                          value: TopicSortField.due,
                          child: Text('Cần ôn'),
                        ),
                        DropdownMenuItem(
                          value: TopicSortField.learned,
                          child: Text('Đã học'),
                        ),
                        DropdownMenuItem(
                          value: TopicSortField.mastered,
                          child: Text('Đã thuộc'),
                        ),
                      ],
                      onChanged: (value) {
                        if (value != null) {
                          provider.setTopicSortField(value);
                        }
                      },
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.outlined(
                    tooltip: provider.topicSortAscending
                        ? 'Tăng dần (đổi sang giảm dần)'
                        : 'Giảm dần (đổi sang tăng dần)',
                    onPressed: provider.toggleTopicSortDirection,
                    icon: Icon(
                      provider.topicSortAscending
                          ? Icons.arrow_upward
                          : Icons.arrow_downward,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              AppCard(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: Column(
                  children: [
                    if (provider.visibleTopics.isEmpty)
                      const Padding(
                        padding: EdgeInsets.all(18),
                        child: Text(
                          'Không tìm thấy chủ đề phù hợp.',
                          style: TextStyle(color: AppColors.slate500),
                        ),
                      ),
                    ...provider.visibleTopics.map((topic) {
                      final ratio = topic.total <= 0
                          ? 0.0
                          : (topic.learned / topic.total)
                                .clamp(0.0, 1.0)
                                .toDouble();
                      return Row(
                        children: [
                          Expanded(
                            child: ProgressRow(
                              title: topic.name,
                              progressText: '${topic.learned}/${topic.total}',
                              value: ratio,
                              color: ratio >= 1
                                  ? AppColors.success
                                  : AppColors.brand,
                              onTap: () => _onOpenTopic(topic),
                            ),
                          ),
                          IconButton(
                            tooltip: topic.favorite
                                ? 'Bỏ yêu thích'
                                : 'Thêm yêu thích',
                            onPressed: () => _onToggleFavorite(topic),
                            icon: Icon(
                              topic.favorite
                                  ? Icons.favorite
                                  : Icons.favorite_border,
                              color: topic.favorite
                                  ? AppColors.danger
                                  : AppColors.slate400,
                            ),
                          ),
                        ],
                      );
                    }),
                  ],
                ),
              ),
              if (provider.topicTotalPages > 1)
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    IconButton(
                      onPressed: provider.topicPage > 1
                          ? () => provider.setTopicPage(provider.topicPage - 1)
                          : null,
                      icon: const Icon(Icons.chevron_left),
                    ),
                    Text(
                      'Trang ${provider.topicPage}/${provider.topicTotalPages}',
                    ),
                    IconButton(
                      onPressed: provider.topicPage < provider.topicTotalPages
                          ? () => provider.setTopicPage(provider.topicPage + 1)
                          : null,
                      icon: const Icon(Icons.chevron_right),
                    ),
                  ],
                ),
              if (provider.status == TopicsStatus.loading) ...[
                const SizedBox(height: 12),
                const LinearProgressIndicator(minHeight: 2),
              ],
              if (provider.persistenceError != null) ...[
                const SizedBox(height: 8),
                Text(
                  provider.persistenceError!,
                  style: const TextStyle(
                    color: AppColors.warning,
                    fontSize: 12,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
