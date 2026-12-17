import 'package:flutter/material.dart';

import '../../../../core/errors/app_exception.dart';

import 'package:provider/provider.dart';

import '../../../../shared/widgets/app_card.dart';
import '../../../../theme/app_colors.dart';
import '../../models/personal_vocabulary_models.dart';
import '../../providers/personal_vocabulary_provider.dart';
import 'flashcard_session_screen.dart';
import 'flashcard_session_start_dialog.dart';
import 'personal_vocabulary_topic_screen.dart';

class PersonalVocabularyScreen extends StatefulWidget {
  const PersonalVocabularyScreen({super.key});
  @override
  State<PersonalVocabularyScreen> createState() =>
      _PersonalVocabularyScreenState();
}

class _PersonalVocabularyScreenState extends State<PersonalVocabularyScreen> {
  final _search = TextEditingController();
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<PersonalVocabularyProvider>().loadTopics();
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _editTopic([PersonalVocabularyTopic? topic]) async {
    final value = await showDialog<String>(
      context: context,
      builder: (_) => _PersonalVocabularyTopicDialog(
        initialName: topic?.name ?? '',
        isEditing: topic != null,
      ),
    );

    if (!mounted || value == null) return;

    try {
      await context.read<PersonalVocabularyProvider>().saveTopic(
        topicId: topic?.id,
        topicName: value,
      );
    } catch (error) {
      if (mounted) {
        _showError(error);
      }
    }
  }

  Future<void> _deleteTopic(PersonalVocabularyTopic topic) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Xóa bộ từ vựng?'),
        content: Text(
          'Tất cả ${topic.vocabularyCount} từ thuộc bộ "${topic.name}" cũng sẽ bị xóa.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Xóa'),
          ),
        ],
      ),
    );
    if (!mounted || confirmed != true) return;
    try {
      await context.read<PersonalVocabularyProvider>().deleteTopic(topic.id);
    } catch (error) {
      _showError(error);
    }
  }

  Future<void> _startFlashcards(PersonalVocabularyTopic topic) async {
    final config = await showFlashcardSessionStartDialog(
      context: context,
      scope: 'PERSONAL',
    );
    if (!mounted || config == null) return;

    await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => FlashcardSessionScreen(
          topicId: topic.id,
          topicName: topic.name,
          mode: config.mode,
          limit: config.limit,
          scope: config.scope,
        ),
      ),
    );
    if (mounted) {
      await context.read<PersonalVocabularyProvider>().loadTopics(
        forceRefresh: true,
      );
    }
  }

  void _showError(Object error) {
    final message = error is AppException ? error.message : error.toString();
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final provider = context.watch<PersonalVocabularyProvider>();
    return Scaffold(
      backgroundColor: AppColors.bg,
      appBar: AppBar(
        title: const Text('Từ vựng cá nhân'),
        backgroundColor: AppColors.bg,
        foregroundColor: AppColors.slate900,
        elevation: 0,
        actions: [
          IconButton(
            tooltip: 'Tạo bộ từ',
            onPressed: provider.isSaving ? null : () => _editTopic(),
            icon: const Icon(Icons.add),
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
              child: TextField(
                controller: _search,
                textInputAction: TextInputAction.search,
                onSubmitted: (value) =>
                    provider.loadTopics(keyword: value, forceRefresh: true),
                decoration: InputDecoration(
                  hintText: 'Tìm bộ từ vựng...',
                  prefixIcon: const Icon(Icons.search),
                  suffixIcon: IconButton(
                    onPressed: () {
                      _search.clear();
                      provider.loadTopics(forceRefresh: true);
                    },
                    icon: const Icon(Icons.close),
                  ),
                ),
              ),
            ),
            Expanded(child: _buildList(provider)),
          ],
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: provider.isSaving ? null : () => _editTopic(),
        icon: const Icon(Icons.create_new_folder_outlined),
        label: const Text('Tạo bộ từ'),
      ),
    );
  }

  Widget _buildList(PersonalVocabularyProvider provider) {
    if (provider.topicStatus == PersonalVocabularyStatus.loading &&
        provider.topics.isEmpty)
      return const Center(child: CircularProgressIndicator());
    if (provider.topicStatus == PersonalVocabularyStatus.error &&
        provider.topics.isEmpty)
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(provider.errorMessage ?? 'Không thể tải dữ liệu.'),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: () => provider.loadTopics(forceRefresh: true),
                child: const Text('Thử lại'),
              ),
            ],
          ),
        ),
      );
    if (provider.topics.isEmpty)
      return const Center(child: Text('Bạn chưa tạo bộ từ vựng cá nhân nào.'));
    return RefreshIndicator(
      onRefresh: () => provider.loadTopics(forceRefresh: true),
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 88),
        itemCount: provider.topics.length,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (context, index) {
          final topic = provider.topics[index];
          return AppCard(
            child: ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const CircleAvatar(child: Icon(Icons.book_outlined)),
              title: Text(
                topic.name,
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
              subtitle: Text('${topic.vocabularyCount} từ'),
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => PersonalVocabularyTopicScreen(topic: topic),
                ),
              ),
              trailing: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  IconButton(
                    tooltip: 'Học bộ từ này bằng Flashcard cá nhân',
                    onPressed: () => _startFlashcards(topic),
                    icon: const Icon(Icons.style_outlined),
                    color: AppColors.brand,
                  ),
                  PopupMenuButton<String>(
                    onSelected: (value) {
                      if (value == 'edit') _editTopic(topic);
                      if (value == 'delete') _deleteTopic(topic);
                    },
                    itemBuilder: (_) => const [
                      PopupMenuItem(value: 'edit', child: Text('Đổi tên')),
                      PopupMenuItem(value: 'delete', child: Text('Xóa')),
                    ],
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _PersonalVocabularyTopicDialog extends StatefulWidget {
  const _PersonalVocabularyTopicDialog({
    required this.initialName,
    required this.isEditing,
  });

  final String initialName;
  final bool isEditing;

  @override
  State<_PersonalVocabularyTopicDialog> createState() =>
      _PersonalVocabularyTopicDialogState();
}

class _PersonalVocabularyTopicDialogState
    extends State<_PersonalVocabularyTopicDialog> {
  late final TextEditingController _controller;
  final GlobalKey<FormState> _formKey = GlobalKey<FormState>();

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.initialName);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _save() {
    if (!_formKey.currentState!.validate()) return;

    Navigator.of(context).pop(_controller.text.trim());
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.isEditing ? 'Đổi tên bộ từ vựng' : 'Tạo bộ từ vựng'),
      content: Form(
        key: _formKey,
        child: TextFormField(
          controller: _controller,
          autofocus: true,
          maxLength: 255,
          textCapitalization: TextCapitalization.sentences,
          decoration: const InputDecoration(
            labelText: 'Tên bộ từ vựng',
            hintText: 'Ví dụ: Từ vựng TOEIC Part 1',
          ),
          validator: (value) {
            if (value == null || value.trim().isEmpty) {
              return 'Nhập tên bộ từ vựng.';
            }
            return null;
          },
          onFieldSubmitted: (_) => _save(),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Hủy'),
        ),
        FilledButton(onPressed: _save, child: const Text('Lưu')),
      ],
    );
  }
}
