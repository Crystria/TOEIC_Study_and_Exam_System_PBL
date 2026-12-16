import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../../shared/widgets/app_card.dart';
import '../../../../theme/app_colors.dart';
import '../../models/grammar_lesson.dart';
import '../../providers/grammar_list_provider.dart';
import '../../providers/personal_grammar_provider.dart';
import 'grammar_lesson_screen.dart';
import 'personal_grammar_editor_screen.dart';

class GrammarListScreen extends StatefulWidget {
  const GrammarListScreen({super.key});

  @override
  State<GrammarListScreen> createState() => _GrammarListScreenState();
}

class _GrammarListScreenState extends State<GrammarListScreen> {
  final TextEditingController _keywordController = TextEditingController();

  bool _showPersonal = false;
  String? _selectedCategory;

  @override
  void initState() {
    super.initState();

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;

      final provider = context.read<GrammarListProvider>();

      if (provider.status == GrammarListFetchStatus.idle ||
          provider.status == GrammarListFetchStatus.error) {
        provider.loadLessons();
      }
    });
  }

  @override
  void dispose() {
    _keywordController.dispose();
    super.dispose();
  }

  Future<void> _refresh() {
    if (_showPersonal) {
      return context.read<PersonalGrammarProvider>().loadLessons(
        forceRefresh: true,
      );
    }

    return context.read<GrammarListProvider>().loadLessons(forceRefresh: true);
  }

  // ============================================================
  // LIBRARY SWITCHING
  // ============================================================

  void _selectLibrary(bool personal) {
    setState(() {
      _showPersonal = personal;
      _selectedCategory = null;
      _keywordController.clear();
    });

    if (personal) {
      final provider = context.read<PersonalGrammarProvider>();

      if (provider.status == PersonalGrammarFetchStatus.idle ||
          provider.status == PersonalGrammarFetchStatus.error) {
        provider.loadLessons();
      }
    }
  }

  Widget _buildTabs() {
    Widget tab(String label, bool selected, VoidCallback onTap) {
      return Expanded(
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(12),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            padding: const EdgeInsets.symmetric(vertical: 12),
            decoration: BoxDecoration(
              color: selected ? AppColors.blueChipBg : Colors.transparent,
              borderRadius: BorderRadius.circular(12),
            ),
            alignment: Alignment.center,
            child: Text(
              label,
              style: TextStyle(
                fontSize: 13,
                fontWeight: selected ? FontWeight.w800 : FontWeight.w600,
                color: selected ? AppColors.brand : AppColors.slate700,
              ),
            ),
          ),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: AppColors.border),
        borderRadius: BorderRadius.circular(15),
      ),
      child: Row(
        children: [
          tab('Thư viện chung', !_showPersonal, () => _selectLibrary(false)),
          tab('Của tôi', _showPersonal, () => _selectLibrary(true)),
        ],
      ),
    );
  }

  // ============================================================
  // SEARCH AND CATEGORY FILTER
  // ============================================================

  List<String> _categories(List<GrammarLesson> lessons) {
    final values = lessons
        .map((lesson) => lesson.category.trim())
        .where((category) => category.isNotEmpty)
        .toSet()
        .toList();

    values.sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));

    return values;
  }

  List<GrammarLesson> _filteredLessons(
    List<GrammarLesson> lessons,
    List<String> categories,
  ) {
    final keyword = _keywordController.text.trim().toLowerCase();

    final category = categories.contains(_selectedCategory)
        ? _selectedCategory?.toLowerCase()
        : null;

    return lessons
        .where((lesson) {
          final content = lesson.contentMarkdown ?? '';

          final matchesKeyword =
              keyword.isEmpty ||
              lesson.title.toLowerCase().contains(keyword) ||
              lesson.summary.toLowerCase().contains(keyword) ||
              content.toLowerCase().contains(keyword);

          final matchesCategory =
              category == null || lesson.category.toLowerCase() == category;

          return matchesKeyword && matchesCategory;
        })
        .toList(growable: false);
  }

  Widget _buildFilters(List<String> categories) {
    final selected = categories.contains(_selectedCategory)
        ? _selectedCategory!
        : '';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text(
          'Từ khóa',
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: AppColors.slate700,
          ),
        ),
        const SizedBox(height: 6),

        TextField(
          controller: _keywordController,
          onChanged: (_) => setState(() {}),
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            hintText: 'Tìm tên hoặc nội dung bài học...',
            prefixIcon: const Icon(Icons.search_rounded),
            suffixIcon: _keywordController.text.isEmpty
                ? null
                : IconButton(
                    tooltip: 'Xóa từ khóa',
                    onPressed: () {
                      _keywordController.clear();
                      setState(() {});
                    },
                    icon: const Icon(Icons.close_rounded),
                  ),
          ),
        ),

        const SizedBox(height: 12),

        const Text(
          'Danh mục',
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: AppColors.slate700,
          ),
        ),
        const SizedBox(height: 6),

        DropdownButtonFormField<String>(
          value: selected,
          isExpanded: true,
          decoration: const InputDecoration(
            prefixIcon: Icon(Icons.filter_list_rounded),
          ),
          items: [
            const DropdownMenuItem<String>(
              value: '',
              child: Text('Tất cả danh mục'),
            ),
            ...categories.map(
              (category) => DropdownMenuItem<String>(
                value: category,
                child: Text(category, overflow: TextOverflow.ellipsis),
              ),
            ),
          ],
          onChanged: (value) {
            setState(() {
              _selectedCategory = value == null || value.isEmpty ? null : value;
            });
          },
        ),
      ],
    );
  }

  // ============================================================
  // COMMON LIBRARY
  // ============================================================

  Future<void> _openCommonLesson(GrammarLesson lesson) async {
    final provider = context.read<GrammarListProvider>();

    provider.markLessonStarted(lesson.id);

    final completed = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => GrammarLessonScreen(lessonId: lesson.id),
      ),
    );

    if (!mounted) return;

    if (completed == true) {
      provider.markLessonDone(lesson.id);
    }
  }

  Widget _buildProgress(GrammarListProvider provider) {
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Tiến độ học',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: AppColors.slate900,
                ),
              ),
              Text(
                '${provider.completedCount}/${provider.totalCount} bài',
                style: const TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w800,
                  color: AppColors.brand,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: LinearProgressIndicator(
              value: provider.completionRate,
              minHeight: 7,
              backgroundColor: AppColors.slate200,
              color: AppColors.brand,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCommonCard(GrammarLesson lesson, GrammarListProvider provider) {
    final progress = provider.lessonStatus(lesson.id);

    final (label, color) = switch (progress) {
      GrammarProgressStatus.completed => ('Đã hoàn thành', AppColors.success),
      GrammarProgressStatus.inProgress => ('Đang học', AppColors.warning),
      GrammarProgressStatus.notStarted => ('Chưa học', AppColors.slate500),
    };

    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: AppCard(
        padding: const EdgeInsets.all(14),
        child: InkWell(
          onTap: () => _openCommonLesson(lesson),
          borderRadius: BorderRadius.circular(12),
          child: Row(
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(
                  color: AppColors.blueChipBg,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: const Icon(
                  Icons.menu_book_outlined,
                  color: AppColors.blueChipFg,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      lesson.title,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                        color: AppColors.slate900,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      lesson.category,
                      style: const TextStyle(
                        fontSize: 11,
                        color: AppColors.slate500,
                      ),
                    ),
                    const SizedBox(height: 5),
                    Text(
                      lesson.summary,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.slate700,
                        height: 1.35,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    label,
                    style: TextStyle(
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                      color: color,
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Icon(Icons.chevron_right, color: AppColors.slate400),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  // ============================================================
  // PERSONAL LIBRARY
  // ============================================================

  Future<void> _openPersonalLesson(GrammarLesson lesson) {
    return Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (_) =>
            GrammarLessonScreen(lessonId: lesson.id, isPersonal: true),
      ),
    );
  }

  Future<void> _createLesson() async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => const PersonalGrammarEditorScreen(),
      ),
    );

    if (!mounted || saved != true) return;

    await context.read<PersonalGrammarProvider>().loadLessons(
      forceRefresh: true,
    );
  }

  Future<void> _editLesson(GrammarLesson lesson) async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => PersonalGrammarEditorScreen(lesson: lesson),
      ),
    );

    if (!mounted || saved != true) return;

    await context.read<PersonalGrammarProvider>().loadLessons(
      forceRefresh: true,
    );
  }

  Future<void> _deleteLesson(GrammarLesson lesson) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          title: const Text('Xóa bài ngữ pháp?'),
          content: Text(
            'Bài "${lesson.title}" sẽ bị xóa khỏi thư viện cá nhân.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: const Text('Hủy'),
            ),
            FilledButton(
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.danger,
                foregroundColor: Colors.white,
              ),
              onPressed: () => Navigator.pop(dialogContext, true),
              child: const Text('Xóa'),
            ),
          ],
        );
      },
    );

    if (confirmed != true || !mounted) return;

    try {
      await context.read<PersonalGrammarProvider>().deleteLesson(lesson.id);

      if (!mounted) return;

      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Đã xóa bài ngữ pháp cá nhân.')),
      );
    } catch (_) {
      if (!mounted) return;

      final message =
          context.read<PersonalGrammarProvider>().errorMessage ??
          'Không thể xóa bài học. Vui lòng thử lại.';

      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(message)));
    }
  }

  Widget _buildPersonalCard(
    GrammarLesson lesson,
    PersonalGrammarProvider provider,
  ) {
    final busy = provider.isSaving || provider.deletingId != null;

    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: AppCard(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(
                    color: AppColors.blueChipBg,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(
                    Icons.menu_book_rounded,
                    color: AppColors.blueChipFg,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        lesson.title,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                          color: AppColors.slate900,
                        ),
                      ),
                      const SizedBox(height: 5),
                      Text(
                        lesson.category,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: AppColors.brand,
                        ),
                      ),
                      const SizedBox(height: 5),
                      Text(
                        lesson.summary,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppColors.slate700,
                          height: 1.4,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            const Divider(height: 1),
            const SizedBox(height: 6),
            Row(
              children: [
                TextButton.icon(
                  onPressed: () => _openPersonalLesson(lesson),
                  icon: const Icon(Icons.menu_book_outlined, size: 17),
                  label: const Text('Đọc bài'),
                ),
                const Spacer(),
                IconButton(
                  tooltip: 'Sửa bài học',
                  onPressed: busy ? null : () => _editLesson(lesson),
                  icon: const Icon(Icons.edit_outlined),
                  color: AppColors.slate700,
                ),
                IconButton(
                  tooltip: 'Xóa bài học',
                  onPressed: busy ? null : () => _deleteLesson(lesson),
                  icon: const Icon(Icons.delete_outline_rounded),
                  color: AppColors.danger,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  // ============================================================
  // EMPTY STATE
  // ============================================================

  Widget _buildEmpty(String title, String description, {VoidCallback? action}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 34, horizontal: 16),
      child: Column(
        children: [
          const Icon(
            Icons.menu_book_outlined,
            size: 42,
            color: AppColors.slate400,
          ),
          const SizedBox(height: 12),
          Text(
            title,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w800,
              color: AppColors.slate900,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            description,
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 12,
              color: AppColors.slate500,
              height: 1.4,
            ),
          ),
          if (action != null) ...[
            const SizedBox(height: 14),
            OutlinedButton.icon(
              onPressed: action,
              icon: const Icon(Icons.add_rounded),
              label: const Text('Thêm bài ngữ pháp'),
            ),
          ],
        ],
      ),
    );
  }

  // ============================================================
  // MAIN UI
  // ============================================================

  @override
  Widget build(BuildContext context) {
    final common = context.watch<GrammarListProvider>();
    final personal = context.watch<PersonalGrammarProvider>();

    final allLessons = _showPersonal ? personal.lessons : common.lessons;

    final categories = _categories(allLessons);

    final visibleLessons = _filteredLessons(allLessons, categories);

    final isLoading = _showPersonal
        ? personal.status == PersonalGrammarFetchStatus.loading &&
              personal.lessons.isEmpty
        : common.status == GrammarListFetchStatus.loading &&
              common.lessons.isEmpty;

    final hasError = _showPersonal
        ? personal.status == PersonalGrammarFetchStatus.error &&
              personal.lessons.isEmpty
        : common.status == GrammarListFetchStatus.error &&
              common.lessons.isEmpty;

    final errorMessage = _showPersonal
        ? personal.errorMessage
        : common.errorMessage;

    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        backgroundColor: AppColors.bg,
        foregroundColor: AppColors.slate900,
        elevation: 0,
        title: const Text(
          'Ngữ pháp',
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
        ),
        leading: IconButton(
          tooltip: 'Quay lại',
          icon: const Icon(Icons.arrow_back_rounded),
          onPressed: () => Navigator.of(context).pop(),
        ),
      ),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
            children: [
              const Text(
                'Học các cấu trúc thường gặp trong TOEIC Listening & Reading.',
                style: TextStyle(fontSize: 13, color: AppColors.slate500),
              ),

              const SizedBox(height: 14),

              _buildTabs(),

              // PERSONAL LIBRARY HEADER
              if (_showPersonal) ...[
                const SizedBox(height: 16),
                const Text(
                  'Tạo và lưu bài học, ví dụ và ghi chú ngữ pháp riêng trong tài khoản của bạn.',
                  style: TextStyle(
                    fontSize: 12,
                    color: AppColors.slate500,
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 16),

                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Bài ngữ pháp của tôi',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                              color: AppColors.slate900,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            '${personal.totalCount} bài học',
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppColors.slate500,
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Flexible(
                      child: FilledButton.icon(
                        onPressed: personal.isSaving ? null : _createLesson,
                        icon: const Icon(Icons.add_rounded, size: 18),
                        label: const Text('Thêm bài'),
                      ),
                    ),
                  ],
                ),
              ],

              const SizedBox(height: 16),

              _buildFilters(categories),

              // COMMON LIBRARY PROGRESS
              if (!_showPersonal) ...[
                const SizedBox(height: 16),
                _buildProgress(common),

                if (common.persistenceError != null) ...[
                  const SizedBox(height: 8),
                  Text(
                    common.persistenceError!,
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.danger,
                    ),
                  ),
                ],
              ],

              const SizedBox(height: 18),

              // LOADING
              if (isLoading)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 40),
                  child: Center(child: CircularProgressIndicator()),
                )
              // ERROR
              else if (hasError)
                _buildEmpty(
                  'Không thể tải bài học',
                  errorMessage ?? 'Vui lòng kiểm tra kết nối và thử lại.',
                  action: () {
                    if (_showPersonal) {
                      personal.loadLessons(forceRefresh: true);
                    } else {
                      common.loadLessons(forceRefresh: true);
                    }
                  },
                )
              // EMPTY
              else if (visibleLessons.isEmpty)
                _buildEmpty(
                  _showPersonal
                      ? 'Chưa có bài học phù hợp'
                      : 'Không tìm thấy bài học',
                  _showPersonal && personal.lessons.isEmpty
                      ? 'Tạo bài ngữ pháp đầu tiên để lưu ví dụ và ghi chú của riêng bạn.'
                      : 'Thử thay đổi từ khóa hoặc danh mục để tìm bài học.',
                  action: _showPersonal && personal.lessons.isEmpty
                      ? _createLesson
                      : null,
                )
              // LESSON LIST
              else ...[
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      _showPersonal ? 'Bài học cá nhân' : 'Danh sách chủ điểm',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: AppColors.slate900,
                      ),
                    ),
                    Text(
                      '${visibleLessons.length} bài học',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.slate500,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),

                ...visibleLessons.map(
                  (lesson) => _showPersonal
                      ? _buildPersonalCard(lesson, personal)
                      : _buildCommonCard(lesson, common),
                ),
              ],

              if ((_showPersonal &&
                      personal.status == PersonalGrammarFetchStatus.loading) ||
                  (!_showPersonal &&
                      common.status == GrammarListFetchStatus.loading))
                const Padding(
                  padding: EdgeInsets.only(top: 8),
                  child: LinearProgressIndicator(minHeight: 2),
                ),

              if (_showPersonal &&
                  personal.errorMessage != null &&
                  !hasError) ...[
                const SizedBox(height: 10),
                Text(
                  personal.errorMessage!,
                  style: const TextStyle(fontSize: 12, color: AppColors.danger),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
